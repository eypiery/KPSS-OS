"use client";

import { useEffect } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function KocError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("AI Koç sayfa hatası:", error);
  }, [error]);

  return (
    <div className="flex min-h-[calc(100dvh-4rem-4.5rem)] w-full flex-col items-center justify-center bg-[var(--app-canvas)] p-6 text-center md:min-h-[calc(100dvh-4rem)]">
      <div className="mb-4 flex size-12 items-center justify-center rounded-xl border border-destructive/30 bg-[var(--app-surface)] text-destructive">
        <AlertCircle className="size-6" aria-hidden="true" />
      </div>
      <p className="app-eyebrow">AI Koç</p>
      <h1 className="mt-1 font-heading text-xl font-semibold text-foreground">AI Koç yüklenemedi</h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
        Çalışma verileri alınırken beklenmeyen bir sorun oluştu. Lütfen tekrar dene.
      </p>
      <Button
        size="lg"
        onClick={() => reset()}
        data-primary-action
        className="mt-6 min-h-11 gap-2 px-5"
      >
        <RotateCcw className="size-4" aria-hidden="true" />
        <span>Yeniden dene</span>
      </Button>
    </div>
  );
}
