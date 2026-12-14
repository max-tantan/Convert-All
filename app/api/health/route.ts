import { neon } from "@neondatabase/serverless";

export async function GET() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    return Response.json({ status: "error", message: "DATABASE_URL is not configured" }, { status: 503 });
  }

  const sql = neon(databaseUrl);
  const [result] = await sql`SELECT 1 AS connected`;

  return Response.json({ status: "ok", postgres: Number(result.connected) === 1 });
}
