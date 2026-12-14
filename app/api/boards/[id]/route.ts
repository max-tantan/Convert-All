import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const pin = new URL(req.url).searchParams.get("pin") || "";
  const sql = getDb();
  const boards = await sql`SELECT id, name, pin, created_at FROM boards WHERE id = ${id} LIMIT 1`;
  const board = boards[0];
  if (!board) return NextResponse.json({ error: "Papan tidak ditemukan" }, { status: 404 });
  if (board.pin && board.pin !== pin) {
    return NextResponse.json({ error: "PIN salah", needsPin: true }, { status: 401 });
  }
  const [members, papers, strings] = await Promise.all([
    sql`SELECT id, board_id, name, color FROM members WHERE board_id = ${id} ORDER BY created_at ASC`,
    sql`SELECT id, board_id, title, description, owner_ids, to_char(deadline,'YYYY-MM-DD') as deadline, estimate, status, x, y, rot, updated_at, updated_by FROM papers WHERE board_id = ${id} ORDER BY updated_at ASC`,
    sql`SELECT id, board_id, from_paper, to_paper, kind FROM strings WHERE board_id = ${id}`,
  ]);
  return NextResponse.json({ board: { ...board, pin: board.pin ? "***" : null }, members, papers, strings });
}
