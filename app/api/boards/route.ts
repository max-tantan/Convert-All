import { NextResponse } from "next/server";
import { getDb, uid, MEMBER_COLORS } from "@/lib/db";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const name = String(body.name || "").trim().slice(0, 80);
  const creator = String(body.creator || "").trim().slice(0, 40);
  const pin = String(body.pin || "").trim().slice(0, 40) || null;
  if (!name) return NextResponse.json({ error: "Nama papan wajib diisi" }, { status: 400 });
  if (!creator) return NextResponse.json({ error: "Nama kamu wajib diisi" }, { status: 400 });

  const sql = getDb();
  const boardId = uid("b");
  const memberId = uid("m");
  await sql`INSERT INTO boards (id, name, pin) VALUES (${boardId}, ${name}, ${pin})`;
  await sql`INSERT INTO members (id, board_id, name, color) VALUES (${memberId}, ${boardId}, ${creator}, ${MEMBER_COLORS[0]})`;

  return NextResponse.json({ boardId, memberId });
}
