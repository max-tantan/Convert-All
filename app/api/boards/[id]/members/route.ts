import { NextResponse } from "next/server";
import { getDb, uid, MEMBER_COLORS } from "@/lib/db";
import { requireBoard } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const pin = String(body.pin || "");
  const name = String(body.name || "").trim().slice(0, 40);
  if (!name) return NextResponse.json({ error: "Nama wajib diisi" }, { status: 400 });
  const auth = await requireBoard(id, pin);
  if ("error" in auth) return auth.error;
  const sql = getDb();
  const existing = await sql`SELECT id, color FROM members WHERE board_id = ${id} AND lower(name) = lower(${name}) LIMIT 1`;
  if (existing[0]) return NextResponse.json({ memberId: existing[0].id, color: existing[0].color, existing: true });
  const count = await sql`SELECT count(*)::int as n FROM members WHERE board_id = ${id}`;
  const color = MEMBER_COLORS[(count[0]?.n ?? 0) % MEMBER_COLORS.length];
  const memberId = uid("m");
  await sql`INSERT INTO members (id, board_id, name, color) VALUES (${memberId}, ${id}, ${name}, ${color})`;
  return NextResponse.json({ memberId, color });
}
