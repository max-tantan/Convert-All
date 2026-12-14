import type { Paper, Thread } from "./types";

export type PaperAnalysis = {
  locked: boolean;
  blockerIds: string[]; // unfinished blockers
  onCriticalPath: boolean;
  bottleneck: number; // number of unfinished dependents (direct+indirect) via blocker edges
  risky: boolean;
  finishBy: string | null; // ISO date estimate
};

export type Analysis = {
  byId: Record<string, PaperAnalysis>;
  criticalPathIds: string[];
  criticalTotalHours: number;
};

function est(p: Paper): number {
  return typeof p.estimate === "number" && p.estimate > 0 ? p.estimate : 1;
}

function isDone(p: Paper) {
  return p.status === "done";
}

export function wouldCreateCycle(edges: Thread[], from: string, to: string): boolean {
  // adding edge from->to creates cycle if there's already a path to->...->from
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (e.kind !== "blocker") continue;
    const list = adj.get(e.from_paper) || [];
    list.push(e.to_paper);
    adj.set(e.from_paper, list);
  }
  // BFS from 'to' following blocker edges to see if we reach 'from'
  const seen = new Set<string>();
  const q = [to];
  while (q.length) {
    const cur = q.shift()!;
    if (cur === from) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const n of adj.get(cur) || []) if (!seen.has(n)) q.push(n);
  }
  return false;
}

export function analyze(papers: Paper[], strings: Thread[], today = new Date()): Analysis {
  const byId: Record<string, Paper> = {};
  for (const p of papers) byId[p.id] = p;

  const blockers = strings.filter((s) => s.kind === "blocker");
  // incoming blockers per paper
  const incoming = new Map<string, string[]>();
  // outgoing blockers per paper
  const outgoing = new Map<string, string[]>();
  for (const p of papers) {
    incoming.set(p.id, []);
    outgoing.set(p.id, []);
  }
  for (const s of blockers) {
    if (!byId[s.from_paper] || !byId[s.to_paper]) continue;
    incoming.get(s.to_paper)!.push(s.from_paper);
    outgoing.get(s.from_paper)!.push(s.to_paper);
  }

  // Critical path: longest chain by estimate sum among unfinished papers.
  // Use memoized DFS on DAG of unfinished papers (blocker edges). Ignore done nodes as blockers in chain start but
  // spec says "among papers not finished"; a done blocker doesn't block but also shouldn't be in chain as a node.
  // We compute length for unfinished nodes only.
  const memo = new Map<string, { len: number; next: string | null }>();
  const visiting = new Set<string>();
  function lengthOf(id: string): { len: number; next: string | null } {
    if (memo.has(id)) return memo.get(id)!;
    const p = byId[id];
    if (!p || isDone(p)) return { len: 0, next: null };
    if (visiting.has(id)) return { len: est(p), next: null }; // safety for bad data
    visiting.add(id);
    let best = { len: 0, next: null as string | null };
    for (const depId of outgoing.get(id) || []) {
      const dep = byId[depId];
      if (!dep || isDone(dep)) continue;
      const child = lengthOf(depId);
      if (child.len > best.len) best = { len: child.len, next: depId };
    }
    visiting.delete(id);
    const res = { len: est(p) + best.len, next: best.next };
    memo.set(id, res);
    return res;
  }

  let criticalStart: string | null = null;
  let criticalTotal = 0;
  for (const p of papers) {
    if (isDone(p)) continue;
    const l = lengthOf(p.id).len;
    if (l > criticalTotal) {
      criticalTotal = l;
      criticalStart = p.id;
    }
  }
  // collect chain (all chains of same max length)
  const criticalSet = new Set<string>();
  const collectChain = (id: string) => {
    let cur: string | null = id;
    while (cur && !criticalSet.has(cur)) {
      criticalSet.add(cur);
      const n: string | null = memo.get(cur)?.next ?? null;
      cur = n && byId[n] && !isDone(byId[n]) ? n : null;
    }
  };
  if (criticalStart) {
    // include all starts that tie
    for (const p of papers) {
      if (isDone(p)) continue;
      if (lengthOf(p.id).len === criticalTotal) collectChain(p.id);
    }
  }
  const criticalPathIds = Array.from(criticalSet);

  // Bottleneck: number of unfinished papers depending on P directly or indirectly via blocker edges.
  const bottleneckMemo = new Map<string, number>();
  function dependentsCount(id: string): number {
    if (bottleneckMemo.has(id)) return bottleneckMemo.get(id)!;
    // count unique unfinished downstream nodes reachable via outgoing blocker edges
    const seen = new Set<string>();
    const q = [...(outgoing.get(id) || [])];
    while (q.length) {
      const cur = q.shift()!;
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const n of outgoing.get(cur) || []) if (!seen.has(n)) q.push(n);
    }
    let count = 0;
    for (const d of seen) if (byId[d] && !isDone(byId[d])) count++;
    bottleneckMemo.set(id, count);
    return count;
  }

  // Risk: perkiraan_selesai(P) = max(today, perkiraan_selesai of all blockers) + estimate(P) hours
  // Compare against deadline end-of-day.
  const finishMemo = new Map<string, number>(); // ms timestamp
  const finishing = new Set<string>();
  const todayMs = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  function finishByMs(id: string): number {
    if (finishMemo.has(id)) return finishMemo.get(id)!;
    const p = byId[id];
    if (!p) return todayMs;
    if (isDone(p)) {
      // done papers don't push schedule; treat as today
      finishMemo.set(id, todayMs);
      return todayMs;
    }
    if (finishing.has(id)) return todayMs + est(p) * 3600000;
    finishing.add(id);
    let base = todayMs;
    for (const bid of incoming.get(id) || []) {
      const b = byId[bid];
      if (!b || isDone(b)) continue;
      base = Math.max(base, finishByMs(bid));
    }
    finishing.delete(id);
    const res = base + est(p) * 3600000;
    finishMemo.set(id, res);
    return res;
  }

  const result: Analysis = { byId: {}, criticalPathIds, criticalTotalHours: criticalTotal };
  for (const p of papers) {
    const blockerIds = (incoming.get(p.id) || []).filter((bid) => byId[bid] && !isDone(byId[bid]));
    let risky = false;
    let finishBy: string | null = null;
    if (!isDone(p)) {
      const fin = finishByMs(p.id);
      finishBy = new Date(fin).toISOString();
      if (p.deadline) {
        const endOfDeadline = new Date(p.deadline + "T23:59:59").getTime();
        risky = fin > endOfDeadline;
      }
    }
    result.byId[p.id] = {
      locked: !isDone(p) && blockerIds.length > 0,
      blockerIds,
      onCriticalPath: criticalSet.has(p.id),
      bottleneck: isDone(p) ? 0 : dependentsCount(p.id),
      risky,
      finishBy,
    };
  }
  return result;
}

export function recommend(papers: Paper[], strings: Thread[], memberId: string): Paper[] {
  const a = analyze(papers, strings);
  const mine = papers.filter(
    (p) => p.owner_ids.includes(memberId) && p.status !== "done" && !a.byId[p.id]?.locked
  );
  const score = (p: Paper) => {
    const info = a.byId[p.id];
    const onCritical = info?.onCriticalPath ? 1 : 0;
    const bottle = info?.bottleneck ?? 0;
    // deadline: closer = smaller timestamp = higher priority. No deadline goes last.
    const deadlineScore = p.deadline ? new Date(p.deadline + "T00:00:00").getTime() : Number.POSITIVE_INFINITY;
    return { onCritical, bottle, deadlineScore };
  };
  return mine.sort((x, y) => {
    const sx = score(x);
    const sy = score(y);
    if (sy.onCritical !== sx.onCritical) return sy.onCritical - sx.onCritical;
    if (sy.bottle !== sx.bottle) return sy.bottle - sx.bottle;
    return sx.deadlineScore - sy.deadlineScore;
  });
}
