"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft, Cable, Download, Focus, Plus, ZoomIn, ZoomOut, Maximize2, Trash2,
  Link2, Sparkles, Lock, AlertTriangle, Flame, UserRound, X, CheckCircle2, CircleDot, CircleDashed,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { BoardSnapshot, Member, Paper, PaperStatus, StringKind, Thread } from "@/lib/types";
import { analyze, recommend } from "@/lib/engine";
import { cn } from "@/lib/utils";

const STATUS_LABEL: Record<PaperStatus, string> = { todo: "Belum mulai", doing: "Dikerjakan", done: "Selesai" };
const STATUS_ORDER: PaperStatus[] = ["todo", "doing", "done"];
const KIND_LABEL: Record<StringKind, string> = { blocker: "Merah (blocker)", related: "Biru (terkait)", bundle: "Kuning (satu paket)" };

type Draft = {
  title: string;
  description: string;
  owner_ids: string[];
  deadline: string;
  estimate: string;
  status: PaperStatus;
};

const emptyDraft: Draft = { title: "", description: "", owner_ids: [], deadline: "", estimate: "", status: "todo" };

function colorFor(memberId: string | undefined, members: Member[]) {
  return members.find((m) => m.id === memberId)?.color || "#FF4D9D";
}

function paperCenter(p: Paper) { return { x: p.x + 130, y: p.y + 72 }; }

function bezier(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = Math.max(80, Math.abs(b.x - a.x) * 0.35);
  const sag = 40 + Math.min(120, Math.abs(b.x - a.x) * 0.08);
  const c1 = { x: a.x + dx, y: a.y + sag };
  const c2 = { x: b.x - dx, y: b.y + sag };
  return `M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`;
}

function statusIcon(status: PaperStatus) {
  if (status === "done") return CheckCircle2;
  if (status === "doing") return CircleDot;
  return CircleDashed;
}

export function BoardClient({ boardId }: { boardId: string }) {
  const router = useRouter();
  const [snap, setSnap] = useState<BoardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsPin, setNeedsPin] = useState(false);
  const [pinInput, setPinInput] = useState(() => (typeof window !== "undefined" ? localStorage.getItem(`tt2_pin_${boardId}`) || "" : ""));
  const [pin, setPin] = useState(() => (typeof window !== "undefined" ? localStorage.getItem(`tt2_pin_${boardId}`) || "" : ""));
  const [me, setMe] = useState<string | null>(() => (typeof window !== "undefined" ? localStorage.getItem(`tt2_member_${boardId}`) : null));
  const [joinName, setJoinName] = useState("");
  const [showJoin, setShowJoin] = useState(false);

  const [pan, setPan] = useState({ x: 40, y: 120 });
  const [zoom, setZoom] = useState(1);
  const [showCritical, setShowCritical] = useState(true);
  const [highlightMine, setHighlightMine] = useState(false);
  const [filterMember, setFilterMember] = useState<string>("all");
  const [recommendIds, setRecommendIds] = useState<string[] | null>(null);

  const [editing, setEditing] = useState<Paper | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [saving, setSaving] = useState(false);

  const [linkingFrom, setLinkingFrom] = useState<string | null>(null);
  const [linkKind, setLinkKind] = useState<StringKind>("blocker");

  const dragRef = useRef<{ id: string; startX: number; startY: number; ox: number; oy: number; moved: boolean } | null>(null);
  const panRef = useRef<{ startX: number; startY: number; ox: number; oy: number } | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const [localPapers, setLocalPapers] = useState<Record<string, { x: number; y: number }>>({});


  const load = useCallback(async (silent = false) => {
    try {
      const res = await fetch(`/api/boards/${boardId}?pin=${encodeURIComponent(pin)}`, { cache: "no-store" });
      const data = await res.json();
      if (res.status === 401 && data.needsPin) {
        setNeedsPin(true);
        setLoading(false);
        return;
      }
      if (!res.ok) throw new Error(data.error || "Gagal memuat papan");
      setSnap(data);
      setNeedsPin(false);
      const storedMe = localStorage.getItem(`tt2_member_${boardId}`);
      if (storedMe && data.members.some((m: Member) => m.id === storedMe)) {
        setMe(storedMe);
        setShowJoin(false);
      } else {
        setShowJoin(true);
      }
    } catch (err) {
      if (!silent) toast.error(err instanceof Error ? err.message : "Gagal memuat papan");
    } finally {
      setLoading(false);
    }
  }, [boardId, pin]);

  useEffect(() => { void load(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [load]);
  useEffect(() => {
    const t = setInterval(() => {
      if (!dragRef.current) load(true);
    }, 3000);
    return () => clearInterval(t);
  }, [load]);

  const papers = useMemo(() => {
    const base = snap?.papers || [];
    return base.map((p) => {
      const loc = localPapers[p.id];
      return loc ? { ...p, x: loc.x, y: loc.y } : p;
    });
  }, [snap, localPapers]);

  const analysis = useMemo(() => analyze(papers, snap?.strings || []), [papers, snap]);
  const myMember = snap?.members.find((m) => m.id === me) || null;

  function apiPin() { return pin || localStorage.getItem(`tt2_pin_${boardId}`) || ""; }

  async function api(path: string, body: unknown) {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request gagal");
    return data;
  }
  async function apiPatch(path: string, body: unknown) {
    const res = await fetch(path, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request gagal");
    return data;
  }
  async function apiDelete(path: string, body: unknown) {
    const res = await fetch(path, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request gagal");
    return data;
  }

  async function joinBoard(e: React.FormEvent) {
    e.preventDefault();
    const name = joinName.trim();
    if (!name) return;
    try {
      const data = await api(`/api/boards/${boardId}/members`, { name, pin: apiPin() });
      localStorage.setItem(`tt2_member_${boardId}`, data.memberId);
      localStorage.setItem(`tt2_name_${boardId}`, name);
      if (apiPin()) localStorage.setItem(`tt2_pin_${boardId}`, apiPin());
      setMe(data.memberId);
      setShowJoin(false);
      await load();
      toast.success(`Masuk sebagai ${name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal masuk");
    }
  }

  function openCreate(status: PaperStatus = "todo") {
    setDraft({ ...emptyDraft, status, owner_ids: me ? [me] : [] });
    setCreating(true);
  }

  function openEdit(p: Paper) {
    setEditing(p);
    setDraft({
      title: p.title,
      description: p.description || "",
      owner_ids: p.owner_ids || [],
      deadline: p.deadline || "",
      estimate: p.estimate == null ? "" : String(p.estimate),
      status: p.status,
    });
  }

  async function submitPaper(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...draft,
        estimate: draft.estimate === "" ? null : Number(draft.estimate),
        deadline: draft.deadline || null,
        updated_by: me,
        pin: apiPin(),
      };
      if (editing) {
        await apiPatch(`/api/boards/${boardId}/papers`, { ...payload, paperId: editing.id });
        toast.success("Kertas diperbarui");
      } else {
        // place near center of current view
        const rect = worldRef.current?.getBoundingClientRect();
        const cx = rect ? (-pan.x + rect.width / 2) / zoom - 130 : 120;
        const cy = rect ? (-pan.y + rect.height / 2) / zoom - 72 : 120;
        await api(`/api/boards/${boardId}/papers`, { ...payload, x: cx + (Math.random() * 40 - 20), y: cy + (Math.random() * 40 - 20) });
        toast.success("Kertas dibuat");
      }
      setCreating(false);
      setEditing(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  }

  async function deletePaper(p: Paper) {
    if (!confirm(`Hapus kertas "${p.title}"?`)) return;
    try {
      await apiDelete(`/api/boards/${boardId}/papers`, { paperId: p.id, pin: apiPin() });
      setEditing(null);
      await load();
      toast.success("Kertas dihapus");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus");
    }
  }

  async function createString(from: string, to: string) {
    try {
      await api(`/api/boards/${boardId}/strings`, { from_paper: from, to_paper: to, kind: linkKind, pin: apiPin() });
      await load();
      toast.success("Benang ditarik");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal membuat benang");
    }
  }

  async function removeString(s: Thread) {
    try {
      await apiDelete(`/api/boards/${boardId}/strings`, { stringId: s.id, pin: apiPin() });
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus benang");
    }
  }

  async function changeStringKind(s: Thread, kind: StringKind) {
    try {
      await apiPatch(`/api/boards/${boardId}/strings`, { stringId: s.id, kind, pin: apiPin() });
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal mengubah benang");
    }
  }

  function onPaperPointerDown(e: React.PointerEvent, p: Paper) {
    if ((e.target as HTMLElement).closest("button[data-nodrag]")) return;
    if (linkingFrom) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { id: p.id, startX: e.clientX, startY: e.clientY, ox: p.x, oy: p.y, moved: false };
  }

  function onPaperPointerMove(e: React.PointerEvent) {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / zoom;
    const dy = (e.clientY - d.startY) / zoom;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) d.moved = true;
    setLocalPapers((prev) => ({ ...prev, [d.id]: { x: d.ox + dx, y: d.oy + dy } }));
  }

  async function onPaperPointerUp(e: React.PointerEvent, p: Paper) {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    const pos = localPapers[d.id] || { x: p.x, y: p.y };
    // determine zone by x
    const zoneWidth = 1200;
    let status: PaperStatus = p.status;
    const centerX = pos.x + 130;
    if (centerX < zoneWidth) status = "todo";
    else if (centerX < zoneWidth * 2) status = "doing";
    else status = "done";

    const changed = Math.abs(pos.x - p.x) > 1 || Math.abs(pos.y - p.y) > 1 || status !== p.status;
    if (changed) {
      // optimistic local update
      setSnap((s) => s ? { ...s, papers: s.papers.map((pp) => pp.id === p.id ? { ...pp, x: pos.x, y: pos.y, status } : pp) } : s);
      try {
        await apiPatch(`/api/boards/${boardId}/papers`, { paperId: p.id, x: pos.x, y: pos.y, status, pin: apiPin(), updated_by: me });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Gagal menyimpan posisi");
        load();
      }
    } else if (!d.moved) {
      // click
      openEdit(p);
    }
    setLocalPapers((prev) => { const n = { ...prev }; delete n[d.id]; return n; });
  }

  function onWorldPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-paper]")) return;
    panRef.current = { startX: e.clientX, startY: e.clientY, ox: pan.x, oy: pan.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onWorldPointerMove(e: React.PointerEvent) {
    if (dragRef.current) return onPaperPointerMove(e);
    const p = panRef.current;
    if (!p) return;
    setPan({ x: p.ox + (e.clientX - p.startX), y: p.oy + (e.clientY - p.startY) });
  }
  function onWorldPointerUp() { panRef.current = null; }

  useEffect(() => {
    const el = worldRef.current;
    if (!el) return;
    function onWheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = -e.deltaY * 0.001;
        setZoom((z) => Math.min(2, Math.max(0.35, +(z + delta).toFixed(2))));
      } else {
        setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
      }
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [snap]);

  function fitView() {
    if (!papers.length) { setPan({ x: 40, y: 120 }); setZoom(1); return; }
    const minX = Math.min(...papers.map((p) => p.x));
    const minY = Math.min(...papers.map((p) => p.y));
    const maxX = Math.max(...papers.map((p) => p.x + 260));
    const maxY = Math.max(...papers.map((p) => p.y + 160));
    const rect = worldRef.current?.getBoundingClientRect();
    const W = rect?.width || 1200;
    const H = rect?.height || 700;
    const pad = 80;
    const z = Math.min(1.1, Math.max(0.35, Math.min((W - pad * 2) / (maxX - minX + 200), (H - pad * 2) / (maxY - minY + 200))));
    setZoom(z);
    setPan({ x: pad - minX * z, y: pad + 40 - minY * z });
  }

  function exportJson() {
    if (!snap) return;
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${snap.board.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "board"}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function doRecommend() {
    if (!me) return toast.error("Pilih namamu dulu");
    const rec = recommend(papers, snap?.strings || [], me);
    setRecommendIds(rec.map((p) => p.id));
    if (rec.length === 0) toast("Tidak ada tugas yang bisa kamu kerjakan sekarang. Mantap atau lagi ketahan blocker.");
    else toast.success(`${rec.length} tugas bisa kamu kerjakan sekarang.`);
  }

  function clearRecommend() { setRecommendIds(null); }

  const visiblePaperIds = useMemo(() => {
    let ids = new Set(papers.map((p) => p.id));
    if (recommendIds) ids = new Set(recommendIds);
    if (filterMember !== "all") ids = new Set(papers.filter((p) => ids.has(p.id) && p.owner_ids.includes(filterMember)).map((p) => p.id));
    return ids;
  }, [papers, recommendIds, filterMember]);

  const boardTitle = snap?.board.name || "Papan";
  const critical = analysis.criticalTotalHours;

  if (loading) {
    return <div className="board-grid flex min-h-dvh items-center justify-center text-sm font-bold text-ink">Memuat papan...</div>;
  }

  if (needsPin) {
    return (
      <div className="board-grid flex min-h-dvh items-center justify-center px-6">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-2xl font-extrabold tracking-tight text-ink">Papan ini pakai PIN</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); localStorage.setItem(`tt2_pin_${boardId}`, pinInput.trim()); setPin(pinInput.trim()); }}>
              <div className="grid gap-2">
                <Label htmlFor="pin-gate" className="font-bold text-ink">PIN</Label>
                <Input id="pin-gate" value={pinInput} onChange={(e) => setPinInput(e.target.value)} />
              </div>
              <Button type="submit" className="bg-blocker text-ink">Buka papan</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!snap) {
    return <div className="board-grid flex min-h-dvh items-center justify-center text-ink">Papan tidak ditemukan.</div>;
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-paper text-ink">
      {/* Top bar */}
      <div className="z-20 flex flex-wrap items-center gap-3 border-b-2 border-ink bg-paper px-4 py-3">
        <button onClick={() => router.push("/")} className="flex items-center gap-2 rounded-sm px-2 py-1 font-bold text-ink hover:bg-muted">
          <ArrowLeft className="size-4" />
          <span className="hidden sm:inline">Beranda</span>
        </button>
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-sm border-2 border-ink bg-blocker text-ink shadow-[2px_2px_0_var(--ink)]">
            <Cable className="size-4" />
          </div>
          <div>
            <div className="font-heading text-lg font-extrabold leading-none tracking-tight text-ink">{boardTitle}</div>
            <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">kode: {boardId}</div>
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {myMember ? (
            <div className="flex items-center gap-2 rounded-sm border-2 border-ink bg-card px-3 py-1.5 text-sm font-bold shadow-[2px_2px_0_var(--ink)]">
              <span className="size-2.5 rounded-full border border-ink" style={{ backgroundColor: myMember.color }} />
              <span className="text-ink">{myMember.name}</span>
            </div>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setShowJoin(true)}>
              <UserRound data-icon="inline-start" />
              Pilih nama
            </Button>
          )}
          <Button size="sm" onClick={() => openCreate()} className="bg-blocker text-ink">
            <Plus data-icon="inline-start" />
            Kertas
          </Button>
        </div>
      </div>

      {/* Toolbar */}
      <div className="z-20 flex flex-wrap items-center gap-2 border-b-2 border-ink bg-muted/60 px-4 py-2">
        <Button size="sm" variant="outline" onClick={recommendIds ? clearRecommend : doRecommend}
          className={recommendIds ? "bg-bundle text-ink" : "bg-card text-ink"}>
          <Sparkles data-icon="inline-start" />
          {recommendIds ? "Tampilkan semua" : "Apa yang bisa kukerjakan?"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setHighlightMine((v) => !v)}
          className={cn("bg-card text-ink", highlightMine && "bg-related text-ink")}>
          <Focus data-icon="inline-start" />
          Sorot saya
        </Button>
        <Button size="sm" variant="outline" onClick={() => setShowCritical((v) => !v)}
          className={cn("bg-card text-ink", showCritical && "bg-blocker text-ink")}>
          <Flame data-icon="inline-start" />
          Jalur kritis {showCritical ? "ON" : "OFF"}
        </Button>

        <div className="mx-1 h-5 w-px bg-ink/20" />

        <div className="flex items-center gap-1">
          <span className="mr-1 text-xs font-bold text-muted-foreground">Filter:</span>
          <Select value={filterMember} onValueChange={(v) => setFilterMember(v || "all")}>
            <SelectTrigger size="sm" className="min-w-[140px] bg-card text-ink">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">Semua anggota</SelectItem>
                {snap.members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        <div className="mx-1 h-5 w-px bg-ink/20" />

        <div className="flex items-center gap-1">
          <Button size="icon-sm" variant="ghost" onClick={() => setZoom((z) => Math.max(0.35, +(z - 0.1).toFixed(2)))} className="text-ink hover:bg-muted">
            <ZoomOut />
          </Button>
          <span className="w-12 text-center font-mono text-xs font-bold text-muted-foreground">{Math.round(zoom * 100)}%</span>
          <Button size="icon-sm" variant="ghost" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2)))} className="text-ink hover:bg-muted">
            <ZoomIn />
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={fitView} className="text-ink hover:bg-muted" title="Pas layar">
            <Maximize2 />
          </Button>
        </div>

        <div className="ml-auto flex items-center gap-3">
          {critical > 0 && (
            <Badge className="bg-blocker font-mono text-ink">
              Jalur kritis: {critical} jam
            </Badge>
          )}
          <Button size="sm" variant="ghost" onClick={exportJson} className="text-ink hover:bg-muted">
            <Download data-icon="inline-start" />
            Ekspor JSON
          </Button>
        </div>
      </div>

      {/* Canvas */}
      <div
        ref={worldRef}
        className="board-grid relative flex-1 overflow-hidden"
        onPointerDown={onWorldPointerDown}
        onPointerMove={onWorldPointerMove}
        onPointerUp={onWorldPointerUp}
        onPointerLeave={onWorldPointerUp}
        style={{ touchAction: "none", cursor: "grab" }}
      >
        <div className="pointer-events-none absolute inset-0 z-[1]">
          <div className="grid h-full grid-cols-3">
            {[
              { key: "todo", label: "BELUM MULAI", tint: "bg-bundle/20" },
              { key: "doing", label: "DIKERJAKAN", tint: "bg-related/15" },
              { key: "done", label: "SELESAI", tint: "bg-done/20" },
            ].map((z) => (
              <div key={z.key} className={`relative border-r-2 border-dashed border-ink/25 last:border-r-0 ${z.tint}`}>
                <div className="absolute left-4 top-4 text-[11px] font-extrabold tracking-[0.22em] text-ink/60">
                  {z.label}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          className="board-smooth absolute left-0 top-0 z-[2] origin-top-left"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, width: 3600, height: 2200 }}
        >
          {/* Strings SVG */}
          <svg className="absolute left-0 top-0 overflow-visible" width={3600} height={2200} style={{ pointerEvents: "none" }}>
            {(snap.strings || []).map((s) => {
              const from = papers.find((p) => p.id === s.from_paper);
              const to = papers.find((p) => p.id === s.to_paper);
              if (!from || !to) return null;
              if (!visiblePaperIds.has(from.id) && !visiblePaperIds.has(to.id) && (recommendIds || filterMember !== "all")) return null;
              const a = paperCenter(from);
              const b = paperCenter(to);
              const d = bezier(a, b);
              const isBlocker = s.kind === "blocker";
              const fromDone = from.status === "done";
              const broken = isBlocker && fromDone;
              const color = s.kind === "blocker" ? "#FF4D9D" : s.kind === "related" ? "#3D7BFF" : "#FFD936";
              const dash = broken ? "10 10" : s.kind === "related" ? "8 8" : s.kind === "bundle" ? "2 8" : undefined;
              const width = isBlocker ? 4 : 3.5;
              const onCritical = showCritical && isBlocker && analysis.byId[from.id]?.onCriticalPath && analysis.byId[to.id]?.onCriticalPath;
              const dim = (recommendIds && !(visiblePaperIds.has(from.id) && visiblePaperIds.has(to.id))) || (highlightMine && me && !(from.owner_ids.includes(me) || to.owner_ids.includes(me)));
              return (
                <g key={s.id} style={{ pointerEvents: "auto", opacity: dim ? 0.15 : broken ? 0.45 : 1 }}>
                  <path d={d} fill="none" stroke="#121008" strokeWidth={width + 3} strokeDasharray={dash} />
                  <path d={d} fill="none" stroke={color} strokeWidth={width} strokeDasharray={dash} />
                  {onCritical && !broken && (
                    <path d={d} fill="none" stroke="#121008" strokeWidth={2} strokeDasharray="3 9" opacity="0.9">
                      <animate attributeName="stroke-dashoffset" from="12" to="0" dur="1.2s" repeatCount="indefinite" />
                    </path>
                  )}
                  {/* hit area */}
                  <path d={d} fill="none" stroke="transparent" strokeWidth={16} style={{ cursor: "pointer" }}
                    onClick={(e) => {
                      e.stopPropagation();
                      const action = window.prompt(`Benang ${KIND_LABEL[s.kind]}\nKetik: merah / biru / kuning untuk ubah, atau hapus`, "");
                      if (!action) return;
                      const v = action.trim().toLowerCase();
                      if (v === "hapus" || v === "delete") return removeString(s);
                      if (v === "merah" || v === "blocker") return changeStringKind(s, "blocker");
                      if (v === "biru" || v === "related") return changeStringKind(s, "related");
                      if (v === "kuning" || v === "bundle") return changeStringKind(s, "bundle");
                    }} />
                </g>
              );
            })}
          </svg>

          {/* Papers */}
          {papers.map((p) => {
            const info = analysis.byId[p.id];
            const ownerColor = colorFor(p.owner_ids[0], snap.members);
            const mine = !!me && p.owner_ids.includes(me);
            const dim = (recommendIds && !recommendIds.includes(p.id)) || (filterMember !== "all" && !p.owner_ids.includes(filterMember)) || (highlightMine && !mine);
            const isReco = recommendIds?.includes(p.id);
            const onCritical = showCritical && info?.onCriticalPath;
            const locked = info?.locked;
            const risky = info?.risky;
            const StatusIcon = statusIcon(p.status);
            return (
              <div
                key={p.id}
                data-paper
                onPointerDown={(e) => onPaperPointerDown(e, p)}
                onPointerMove={onPaperPointerMove}
                onPointerUp={(e) => onPaperPointerUp(e, p)}
                className={cn(
                  "absolute w-[260px] select-none rounded-sm border-2 p-4 text-ink transition-shadow",
                  dim ? "opacity-20" : "opacity-100",
                  locked && "saturate-50",
                  risky && "risk-shake",
                )}
                style={{
                  left: p.x,
                  top: p.y,
                  transform: `rotate(${Math.max(-1.2, Math.min(1.2, p.rot))}deg)`,
                  background: "var(--paper-surface)",
                  borderColor: onCritical ? "var(--blocker)" : risky ? "var(--risky)" : "var(--ink)",
                  boxShadow: "5px 5px 0 0 var(--ink)",
                }}
              >
                {/* pin */}
                <div className="absolute -top-3 left-1/2 flex -translate-x-1/2 flex-col items-center">
                  <div className="size-5 rounded-full border-2 border-ink" style={{ backgroundColor: p.status === "done" ? "var(--done)" : p.status === "doing" ? "var(--related)" : ownerColor }} />
                  <div className="h-2 w-px bg-ink" />
                </div>

                <div className="mb-2 flex items-start justify-between gap-2">
                  <h3 className="pr-2 text-[15px] font-extrabold leading-5 text-ink">
                    {p.title}
                  </h3>
                  <div className="flex shrink-0 items-center gap-1">
                    {locked && <span title="Terkunci blocker"><Lock className="size-3.5 text-blocker" /></span>}
                    {risky && <span title="Berisiko terlambat"><AlertTriangle className="size-3.5 text-risky" /></span>}
                  </div>
                </div>

                {p.description ? (
                  <p className="mb-3 line-clamp-3 text-[13px] leading-5 text-muted-foreground">{p.description}</p>
                ) : null}

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-sm border border-ink bg-paper px-2 py-1 font-bold">
                    <StatusIcon className="size-3" style={{ color: p.status === "done" ? "var(--done)" : p.status === "doing" ? "var(--related)" : "var(--bundle)" }} />
                    {STATUS_LABEL[p.status]}
                  </span>
                  {p.estimate != null && <span className="rounded-sm border border-ink bg-paper px-2 py-1 font-mono font-bold">{p.estimate}j</span>}
                  {p.deadline && <span className="rounded-sm border border-ink bg-paper px-2 py-1 font-mono font-bold">{p.deadline.slice(5)}</span>}
                  {info && info.bottleneck >= 3 && <span className="rounded-sm border border-ink bg-blocker/30 px-2 py-1 font-bold">penyumbat {info.bottleneck}</span>}
                  {isReco && <span className="rounded-sm border border-ink bg-done px-2 py-1 font-bold">bisa dikerjakan</span>}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {p.owner_ids.map((oid) => {
                      const m = snap.members.find((mm) => mm.id === oid);
                      if (!m) return null;
                      return (
                        <span key={oid} className="inline-flex items-center gap-1 rounded-sm border border-ink px-2 py-0.5 text-[10px] font-bold text-ink" style={{ backgroundColor: m.color }}>
                          <span className="size-1.5 rounded-full bg-ink" />
                          {m.name}
                        </span>
                      );
                    })}
                  </div>
                  <button
                    data-nodrag
                    title="Tarik benang dari kertas ini"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (linkingFrom === p.id) { setLinkingFrom(null); return; }
                      if (!linkingFrom) { setLinkingFrom(p.id); toast("Pilih kertas tujuan untuk menyambung benang."); return; }
                      createString(linkingFrom, p.id);
                      setLinkingFrom(null);
                    }}
                    className={cn(
                      "inline-flex size-7 items-center justify-center rounded-sm border-2 border-ink shadow-[2px_2px_0_var(--ink)] transition",
                      linkingFrom === p.id
                        ? "bg-blocker text-ink"
                        : linkingFrom
                          ? "bg-done text-ink animate-pulse"
                          : "bg-card text-ink hover:bg-muted"
                    )}
                  >
                    <Link2 className="size-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* linking hint */}
        {linkingFrom && (
          <div className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-sm border-2 border-ink bg-card px-4 py-2 text-sm font-bold shadow-[4px_4px_0_var(--ink)]">
            <span className="text-ink">Mode tarik benang: pilih kertas tujuan</span>
            <div className="flex items-center gap-1">
              {(["blocker", "related", "bundle"] as StringKind[]).map((k) => (
                <button key={k} onClick={() => setLinkKind(k)}
                  className={cn("rounded-sm border-2 border-ink px-2.5 py-1 text-xs font-bold", linkKind === k ? "text-ink shadow-[2px_2px_0_var(--ink)]" : "bg-muted text-ink hover:bg-accent")}
                  style={linkKind === k ? { backgroundColor: k === "blocker" ? "var(--blocker)" : k === "related" ? "var(--related)" : "var(--bundle)", color: k === "related" ? "#fff" : "var(--ink)" } : undefined}>
                  {k === "blocker" ? "merah" : k === "related" ? "biru" : "kuning"}
                </button>
              ))}
            </div>
            <button onClick={() => setLinkingFrom(null)} className="rounded-sm border-2 border-ink bg-card p-1 text-ink hover:bg-muted"><X className="size-4" /></button>
          </div>
        )}
      </div>

      {/* Join dialog */}
      <Dialog open={showJoin} onOpenChange={setShowJoin}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-extrabold tracking-tight text-ink">Siapa kamu?</DialogTitle>
            <DialogDescription className="text-muted-foreground">Pilih nama supaya tugasmu bisa disorot dan direkomendasikan.</DialogDescription>
          </DialogHeader>
          <form onSubmit={joinBoard} className="flex flex-col gap-4">
            <div className="grid gap-2">
              <Label htmlFor="join-name" className="font-bold text-ink">Nama panggilan</Label>
              <Input id="join-name" value={joinName} onChange={(e) => setJoinName(e.target.value)} placeholder="Contoh: Rani" required />
            </div>
            {snap.members.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <span className="w-full text-xs font-bold text-muted-foreground">Atau pilih yang sudah ada:</span>
                {snap.members.map((m) => (
                  <button key={m.id} type="button" onClick={() => { localStorage.setItem(`tt2_member_${boardId}`, m.id); localStorage.setItem(`tt2_name_${boardId}`, m.name); if (apiPin()) localStorage.setItem(`tt2_pin_${boardId}`, apiPin()); setMe(m.id); setShowJoin(false); toast.success(`Masuk sebagai ${m.name}`); }}
                    className="inline-flex items-center gap-2 rounded-sm border-2 border-ink px-3 py-1.5 text-sm font-bold text-ink hover:opacity-80" style={{ backgroundColor: `${m.color}55` }}>
                    <span className="size-2 rounded-full border border-ink" style={{ backgroundColor: m.color }} />
                    {m.name}
                  </button>
                ))}
              </div>
            )}
            <DialogFooter>
              <Button type="submit" className="bg-related text-ink">Masuk</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create/Edit paper dialog */}
      <Dialog open={creating || !!editing} onOpenChange={(o) => { if (!o) { setCreating(false); setEditing(null); } }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl font-extrabold tracking-tight text-ink">{editing ? "Ubah kertas" : "Kertas baru"}</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {editing ? "Perbarui detail tugas ini." : "Tulis tugas kecil yang jelas. Bisa disambung benang nanti."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitPaper} className="flex flex-col gap-4">
            <div className="grid gap-2">
              <Label htmlFor="title" className="font-bold text-ink">Judul</Label>
              <Input id="title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={80} required placeholder="Contoh: Desain halaman login" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="desc" className="font-bold text-ink">Deskripsi <span className="text-muted-foreground">(opsional)</span></Label>
              <Textarea id="desc" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} maxLength={280} className="min-h-20" placeholder="Detail singkat" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label className="font-bold text-ink">Status</Label>
                <Select value={draft.status} onValueChange={(v) => setDraft({ ...draft, status: (v as PaperStatus) || "todo" })}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {STATUS_ORDER.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="estimate" className="font-bold text-ink">Estimasi (jam)</Label>
                <Input id="estimate" type="number" min="0" step="0.5" value={draft.estimate} onChange={(e) => setDraft({ ...draft, estimate: e.target.value })} placeholder="mis. 6" />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="deadline" className="font-bold text-ink">Deadline <span className="text-muted-foreground">(opsional)</span></Label>
              <Input id="deadline" type="date" value={draft.deadline} onChange={(e) => setDraft({ ...draft, deadline: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label className="font-bold text-ink">PIC</Label>
              <div className="flex flex-wrap gap-2">
                {snap.members.map((m) => {
                  const active = draft.owner_ids.includes(m.id);
                  return (
                    <button key={m.id} type="button"
                      onClick={() => setDraft((d) => ({ ...d, owner_ids: active ? d.owner_ids.filter((x) => x !== m.id) : [...d.owner_ids, m.id] }))}
                      className={cn("inline-flex items-center gap-2 rounded-sm border-2 border-ink px-3 py-1.5 text-sm font-bold text-ink transition", active ? "shadow-[2px_2px_0_var(--ink)]" : "opacity-55 hover:opacity-100")}
                      style={{ backgroundColor: `${m.color}${active ? "" : "44"}` }}>
                      <span className="size-2 rounded-full border border-ink" style={{ backgroundColor: m.color }} />
                      {m.name}
                    </button>
                  );
                })}
                {snap.members.length === 0 && <span className="text-sm text-muted-foreground">Belum ada anggota. Masuk dulu.</span>}
              </div>
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              {editing ? (
                <Button type="button" variant="destructive" onClick={() => deletePaper(editing)}>
                  <Trash2 data-icon="inline-start" />
                  Hapus
                </Button>
              ) : <span />}
              <Button type="submit" disabled={saving} className="bg-blocker text-ink">
                {saving ? "Menyimpan..." : editing ? "Simpan perubahan" : "Buat kertas"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
