"use client";

import { useEffect } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function GunlukError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Günlük sayfa hatası:", error);
  }, [error]);

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] w-full flex-col items-center justify-center p-6 text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <AlertCircle className="size-7" />
      </div>
      <h2 className="text-lg font-bold text-foreground">Günlük çalışma şu an yüklenemiyor</h2>
      <p className="mt-1 max-w-md text-xs text-muted-foreground md:text-sm">
        Planlama servisine ulaşılamadı. Diğer bölümler çalışmaya devam ediyor; lütfen birazdan tekrar deneyin.
      </p>
      <Button size="sm" onClick={() => reset()} className="mt-6 gap-2 rounded-xl">
        <RotateCcw className="size-4" />
        <span>Yeniden Dene</span>
      </Button>
    </div>
  );
}
