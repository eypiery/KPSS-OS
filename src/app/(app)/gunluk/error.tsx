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
    <div className="app-page flex min-h-[calc(100dvh-6rem)] flex-col items-center justify-center">
      <div className="flex max-w-md flex-col items-center rounded-xl bg-[var(--app-surface)] p-6 text-center shadow-[var(--app-shadow)] ring-1 ring-[var(--app-soft-line)] sm:p-8">
        <div
          className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--danger)_12%,var(--app-surface))] text-danger"
          aria-hidden="true"
        >
          <AlertCircle className="size-7" />
        </div>
        <h1 className="font-heading text-xl font-semibold text-foreground">Günlük çalışma şu an yüklenemiyor</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Planlama servisine ulaşılamadı. Diğer bölümler çalışmaya devam ediyor; lütfen birazdan tekrar deneyin.
        </p>
        <Button type="button" size="lg" onClick={() => reset()} className="mt-6 h-11 gap-2">
          <RotateCcw className="size-4" aria-hidden="true" />
          <span>Yeniden Dene</span>
        </Button>
      </div>
    </div>
  );
}
