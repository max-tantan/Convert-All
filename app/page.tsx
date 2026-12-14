"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { ArrowRight, Sparkles, Cable, Target } from "lucide-react";

export default function Home() {
  const router = useRouter();
  const [mode, setMode] = useState<"create" | "join">("create");
  const [name, setName] = useState("");
  const [creator, setCreator] = useState("");
  const [pin, setPin] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, creator, pin }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membuat papan");
      localStorage.setItem(`tt2_member_${data.boardId}`, data.memberId);
      localStorage.setItem(`tt2_name_${data.boardId}`, creator.trim());
      if (pin.trim()) localStorage.setItem(`tt2_pin_${data.boardId}`, pin.trim());
      router.push(`/board/${data.boardId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal membuat papan");
    } finally {
      setLoading(false);
    }
  }

  function onJoin(e: React.FormEvent) {
    e.preventDefault();
    const id = code.trim();
    if (!id) return toast.error("Kode papan wajib diisi");
    if (pin.trim()) localStorage.setItem(`tt2_pin_${id}`, pin.trim());
    router.push(`/board/${id}`);
  }

  return (
    <main className="board-grid relative flex min-h-dvh flex-col overflow-hidden">
      <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col px-6 py-10 md:px-10 md:py-14">
        <div className="mb-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-sm border-2 border-ink bg-blocker text-ink shadow-[3px_3px_0_var(--ink)]">
              <Cable className="size-5" />
            </div>
            <span className="font-heading text-xl font-extrabold tracking-tight text-ink">
              TiksTaks2
            </span>
          </div>
          <Badge className="h-7 rotate-1 bg-related px-3 text-xs font-bold text-ink">
            papan tugas + benang dependensi
          </Badge>
        </div>

        <div className="grid flex-1 items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="max-w-2xl">
            <p className="mb-5 inline-flex items-center gap-2 rounded-sm border-2 border-ink bg-secondary px-3 py-1 text-sm font-bold text-ink shadow-[2px_2px_0_var(--ink)]">
              <Sparkles className="size-3.5" />
              Untuk tim kecil 3–8 orang
            </p>
            <h1 className="max-w-xl text-5xl font-extrabold uppercase leading-[0.95] tracking-tight text-ink md:text-7xl">
              Tarik benangnya.
              <span className="block text-blocker [text-shadow:3px_3px_0_var(--ink)]">
                Lihat yang macet.
              </span>
            </h1>
            <p className="mt-6 max-w-lg text-base leading-7 text-ink/75 md:text-lg">
              Papan tugas visual untuk tim kecil. Hubungkan tugas dengan benang, lalu lihat mana yang terkunci, jalur kritis, dan apa yang bisa dikerjakan sekarang.
            </p>
            <div className="mt-8 flex flex-wrap gap-2.5">
              <div className="rounded-sm border-2 border-ink bg-blocker px-3.5 py-1.5 text-sm font-bold text-ink shadow-[2px_2px_0_var(--ink)]">
                Benang merah = blocker
              </div>
              <div className="rounded-sm border-2 border-ink bg-related px-3.5 py-1.5 text-sm font-bold text-ink shadow-[2px_2px_0_var(--ink)]">
                Jalur kritis otomatis
              </div>
              <div className="rounded-sm border-2 border-ink bg-bundle px-3.5 py-1.5 text-sm font-bold text-ink shadow-[2px_2px_0_var(--ink)]">
                Tanpa akun
              </div>
            </div>
          </div>

          <Card className="md:-rotate-1">
            <CardHeader>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMode("create")}
                  className={`rounded-sm border-2 border-ink px-4 py-2 text-sm font-bold transition ${mode === "create" ? "bg-blocker text-ink shadow-[2px_2px_0_var(--ink)]" : "bg-transparent text-ink/60 hover:bg-muted"}`}
                >
                  Buat papan
                </button>
                <button
                  type="button"
                  onClick={() => setMode("join")}
                  className={`rounded-sm border-2 border-ink px-4 py-2 text-sm font-bold transition ${mode === "join" ? "bg-related text-ink shadow-[2px_2px_0_var(--ink)]" : "bg-transparent text-ink/60 hover:bg-muted"}`}
                >
                  Gabung papan
                </button>
              </div>
              <CardTitle className="text-2xl font-extrabold tracking-tight text-ink">
                {mode === "create" ? "Mulai papan baru" : "Masuk ke papan"}
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                {mode === "create"
                  ? "Beri nama papan dan namamu. PIN opsional."
                  : "Masukkan kode papan yang dibagikan temanmu."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {mode === "create" ? (
                <form onSubmit={onCreate} className="flex flex-col gap-4">
                  <div className="grid gap-2">
                    <Label htmlFor="board-name" className="font-bold text-ink">Nama papan</Label>
                    <Input id="board-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Website Kampus" maxLength={80} required />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="creator" className="font-bold text-ink">Nama kamu</Label>
                    <Input id="creator" value={creator} onChange={(e) => setCreator(e.target.value)} placeholder="Nama panggilan" maxLength={40} required />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="pin-create" className="font-bold text-ink">PIN <span className="text-muted-foreground">(opsional)</span></Label>
                    <Input id="pin-create" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Biar papan nggak sembarang orang" maxLength={40} />
                  </div>
                  <Button type="submit" disabled={loading} className="mt-2 h-11 bg-blocker text-ink">
                    {loading ? "Membuat..." : "Buat papan"}
                    <ArrowRight data-icon="inline-end" />
                  </Button>
                </form>
              ) : (
                <form onSubmit={onJoin} className="flex flex-col gap-4">
                  <div className="grid gap-2">
                    <Label htmlFor="code" className="font-bold text-ink">Kode papan</Label>
                    <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="mis. b_x7k2abcd" required />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="pin-join" className="font-bold text-ink">PIN <span className="text-muted-foreground">(kalau ada)</span></Label>
                    <Input id="pin-join" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="PIN papan" maxLength={40} />
                  </div>
                  <Button type="submit" className="mt-2 h-11 bg-related text-ink">
                    Buka papan
                    <ArrowRight data-icon="inline-end" />
                  </Button>
                </form>
              )}
              <div className="mt-6 flex items-start gap-3 rounded-sm border-2 border-ink bg-secondary p-3 text-sm font-medium text-ink shadow-[3px_3px_0_var(--ink)]">
                <Target className="mt-0.5 size-4 shrink-0 text-ink" />
                <p>Tanpa akun. Bagikan tautan/kode papan ke tim. Data disimpan di Neon Postgres.</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
