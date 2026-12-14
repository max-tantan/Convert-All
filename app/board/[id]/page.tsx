import { Suspense } from "react";
import { BoardClient } from "@/components/board/board-client";

async function BoardPageInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BoardClient boardId={id} />;
}

export default function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="board-grid flex min-h-dvh items-center justify-center text-ink">Memuat papan...</div>}>
      <BoardPageInner params={params} />
    </Suspense>
  );
}
