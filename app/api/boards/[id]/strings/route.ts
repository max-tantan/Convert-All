import { NextResponse } from "next/server";
import { getDb, uid } from "@/lib/db";
import { requireBoard } from "@/lib/auth";
import { wouldCreateCycle } from "@/lib/engine";
import type { Thread } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };
const KINDS = new Set(["blocker", "related", "bundle"]);

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const auth = await requireBoard(id, String(body.pin || ""));
  if ("error" in auth) return auth.error;
  const from = String(body.from_paper || "");
  const to = String(body.to_paper || "");
  const kind = String(body.kind || "blocker");
  if (!from || !to) return NextResponse.json({ error: "from/to wajib" }, { status: 400 });
  if (from === to) return NextResponse.json({ error: "Tidak bisa menyambung kertas ke dirinya sendiri" }, { status: 400 });
  if (!KINDS.has(kind)) return NextResponse.json({ error: "Jenis benang tidak valid" }, { status: 400 });
  const sql = getDb();
  // ensure papers belong to board
  const papers = await sql`SELECT id FROM papers WHERE board_id=${id} AND id IN (${from}, ${to})`;
  if (papers.length < 2) return NextResponse.json({ error: "Kertas tidak ditemukan" }, { status: 404 });

  if (kind === "blocker") {
    const existing = await sql`SELECT id, board_id, from_paper, to_paper, kind FROM strings WHERE board_id=${id}`;
    const threads = existing as unknown as Thread[];
    if (wouldCreateCycle(threads, from, to)) {
      return NextResponse.json({ error: "Benang merah ini membuat siklus. Dibatalkan." }, { status: 400 });
    }
  }

  // avoid duplicate
  const dup = await sql`SELECT id FROM strings WHERE board_id=${id} AND from_paper=${from} AND to_paper=${to} AND kind=${kind} LIMIT 1`;
  if (dup[0]) return NextResponse.json({ string: dup[0], existing: true });

  const sid = uid("s");
  const rows = await sql`
    INSERT INTO strings (id, board_id, from_paper, to_paper, kind)
    VALUES (${sid}, ${id}, ${from}, ${to}, ${kind})
    RETURNING id, board_id, from_paper, to_paper, kind`;
  return NextResponse.json({ string: rows[0] });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const auth = await requireBoard(id, String(body.pin || ""));
  if ("error" in auth) return auth.error;
  const stringId = String(body.stringId || "");
  const kind = String(body.kind || "");
  if (!stringId || !KINDS.has(kind)) return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });
  const sql = getDb();
  const cur = await sql`SELECT id, board_id, from_paper, to_paper, kind FROM strings WHERE id=${stringId} AND board_id=${id} LIMIT 1`;
  const row = cur[0] as unknown as Thread | undefined;
  if (!row) return NextResponse.json({ error: "Benang tidak ditemukan" }, { status: 404 });
  if (kind === "blocker") {
    const existing = await sql`SELECT id, board_id, from_paper, to_paper, kind FROM strings WHERE board_id=${id} AND id <> ${stringId}`;
    const threads = existing as unknown as Thread[];
    if (wouldCreateCycle(threads, row.from_paper, row.to_paper)) {
      return NextResponse.json({ error: "Benang merah ini membuat siklus. Dibatalkan." }, { status: 400 });
    }
  }
  const rows = await sql`UPDATE strings SET kind=${kind} WHERE id=${stringId} AND board_id=${id} RETURNING id, board_id, from_paper, to_paper, kind`;
  return NextResponse.json({ string: rows[0] });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const auth = await requireBoard(id, String(body.pin || ""));
  if ("error" in auth) return auth.error;
  const stringId = String(body.stringId || "");
  if (!stringId) return NextResponse.json({ error: "stringId wajib" }, { status: 400 });
  const sql = getDb();
  await sql`DELETE FROM strings WHERE id=${stringId} AND board_id=${id}`;
  return NextResponse.json({ ok: true });
}
