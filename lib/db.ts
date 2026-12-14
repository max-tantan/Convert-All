import { neon } from "@neondatabase/serverless";

export function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not configured");
  return neon(url);
}

export function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export const MEMBER_COLORS = [
  "#FF4D9D",
  "#59C7F2",
  "#FFD936",
  "#9BE64B",
  "#B8A6FF",
  "#FF8A3D",
  "#67E8F9",
  "#FF9EC4",
];
