export type PaperStatus = "todo" | "doing" | "done";
export type StringKind = "blocker" | "related" | "bundle";

export type Board = { id: string; name: string; pin: string | null; created_at: string };
export type Member = { id: string; board_id: string; name: string; color: string };
export type Paper = {
  id: string;
  board_id: string;
  title: string;
  description: string;
  owner_ids: string[];
  deadline: string | null; // YYYY-MM-DD
  estimate: number | null; // hours
  status: PaperStatus;
  x: number;
  y: number;
  rot: number;
  updated_at: string;
  updated_by: string | null;
};
export type Thread = {
  id: string;
  board_id: string;
  from_paper: string;
  to_paper: string;
  kind: StringKind;
};

export type BoardSnapshot = {
  board: Board;
  members: Member[];
  papers: Paper[];
  strings: Thread[];
};
