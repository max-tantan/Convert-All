import { NextResponse } from "next/server";
import { getDb, uid } from "@/lib/db";
import { requireBoard } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };
const STATUSES = new Set(["todo", "doing", "done"]);

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const auth = await requireBoard(id, String(body.pin || ""));
  if ("error" in auth) return auth.error;
  const title = String(body.title || "").trim().slice(0, 80);
  if (!title) return NextResponse.json({ error: "Judul wajib diisi" }, { status: 400 });
  const description = String(body.description || "").trim().slice(0, 280);
  const owner_ids = Array.isArray(body.owner_ids) ? body.owner_ids.filter((x: unknown) => typeof x === "string").slice(0, 8) : [];
  const deadline = body.deadline ? String(body.deadline).slice(0, 10) : null;
  const estimate = body.estimate === "" || body.estimate == null ? null : Number(body.estimate);
  const status = STATUSES.has(body.status) ? body.status : "todo";
  const x = Number.isFinite(Number(body.x)) ? Number(body.x) : 80;
  const y = Number.isFinite(Number(body.y)) ? Number(body.y) : 80;
  const rot = Number.isFinite(Number(body.rot)) ? Number(body.rot) : (Math.random() * 4 - 2);
  const updated_by = typeof body.updated_by === "string" ? body.updated_by : null;
  const paperId = uid("p");
  const sql = getDb();
  const rows = await sql`
    INSERT INTO papers (id, board_id, title, description, owner_ids, deadline, estimate, status, x, y, rot, updated_by)
    VALUES (${paperId}, ${id}, ${title}, ${description}, ${owner_ids}, ${deadline}, ${Number.isFinite(estimate) ? estimate : null}, ${status}, ${x}, ${y}, ${rot}, ${updated_by})
    RETURNING id, board_id, title, description, owner_ids, to_char(deadline,'YYYY-MM-DD') as deadline, estimate, status, x, y, rot, updated_at, updated_by`;
  return NextResponse.json({ paper: rows[0] });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const auth = await requireBoard(id, String(body.pin || ""));
  if ("error" in auth) return auth.error;
  const paperId = String(body.paperId || "");
  if (!paperId) return NextResponse.json({ error: "paperId wajib" }, { status: 400 });
  // build dynamic update by reading current then merging - simple & safe for small payload
  const sql = getDb();
  const curRows = await sql`SELECT * FROM papers WHERE id = ${paperId} AND board_id = ${id} LIMIT 1`;
  const cur = curRows[0];
  if (!cur) return NextResponse.json({ error: "Kertas tidak ditemukan" }, { status: 404 });
  const next = {
    title: body.title != null ? String(body.title).trim().slice(0, 80) : cur.title,
    description: body.description != null ? String(body.description).trim().slice(0, 280) : cur.description,
    owner_ids: Array.isArray(body.owner_ids) ? body.owner_ids.filter((x: unknown) => typeof x === "string").slice(0, 8) : cur.owner_ids,
    deadline: body.deadline === null ? null : (body.deadline != null ? String(body.deadline).slice(0, 10) : (cur.deadline ? String(cur.deadline).slice(0,10) : null)),
    estimate: body.estimate === null ? null : (body.estimate !== undefined ? (body.estimate === "" ? null : Number(body.estimate)) : cur.estimate),
    status: body.status && STATUSES.has(body.status) ? body.status : cur.status,
    x: body.x !== undefined ? Number(body.x) : Number(cur.x),
    y: body.y !== undefined ? Number(body.y) : Number(cur.y),
    rot: body.rot !== undefined ? Number(body.rot) : Number(cur.rot),
    updated_by: typeof body.updated_by === "string" ? body.updated_by : cur.updated_by,
  };
  if (!next.title) return NextResponse.json({ error: "Judul wajib diisi" }, { status: 400 });
  const rows = await sql`
    UPDATE papers SET
      title=${next.title},
      description=${next.description},
      owner_ids=${next.owner_ids},
      deadline=${next.deadline},
      estimate=${Number.isFinite(next.estimate as number) ? next.estimate : null},
      status=${next.status},
      x=${next.x}, y=${next.y}, rot=${next.rot},
      updated_by=${next.updated_by},
      updated_at=now()
    WHERE id=${paperId} AND board_id=${id}
    RETURNING id, board_id, title, description, owner_ids, to_char(deadline,'YYYY-MM-DD') as deadline, estimate, status, x, y, rot, updated_at, updated_by`;
  return NextResponse.json({ paper: rows[0] });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const auth = await requireBoard(id, String(body.pin || ""));
  if ("error" in auth) return auth.error;
  const paperId = String(body.paperId || "");
  if (!paperId) return NextResponse.json({ error: "paperId wajib" }, { status: 400 });
  const sql = getDb();
  await sql`DELETE FROM papers WHERE id=${paperId} AND board_id=${id}`;
  return NextResponse.json({ ok: true });
}
