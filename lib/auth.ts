import { getDb } from "./db";
import { NextResponse } from "next/server";

export async function requireBoard(id: string, pin: string) {
  const sql = getDb();
  const rows = await sql`SELECT id, name, pin, created_at FROM boards WHERE id = ${id} LIMIT 1`;
  const board = rows[0];
  if (!board) return { error: NextResponse.json({ error: "Papan tidak ditemukan" }, { status: 404 }) };
  if (board.pin && board.pin !== pin) {
    return { error: NextResponse.json({ error: "PIN salah", needsPin: true }, { status: 401 }) };
  }
  return { board };
}
