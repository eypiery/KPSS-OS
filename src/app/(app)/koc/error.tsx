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
    <div className="flex h-[calc(100dvh-3.5rem)] w-full flex-col items-center justify-center p-6 text-center">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive mb-4">
        <AlertCircle className="size-7" />
      </div>
      <h2 className="text-lg font-bold text-foreground">AI Koç yüklenemedi</h2>
      <p className="mt-1 text-xs md:text-sm text-muted-foreground max-w-md">
        Çalışma verileri alınırken beklenmeyen bir sorun oluştu. Lütfen tekrar deneyin.
      </p>
      <Button
        size="sm"
        onClick={() => reset()}
        className="mt-6 gap-2 rounded-xl bg-[var(--section-accent)] text-black font-semibold hover:opacity-90"
      >
        <RotateCcw className="size-4" />
        <span>Yeniden Dene</span>
      </Button>
    </div>
  );
}
