"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

export default function TekrarlarError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Tekrarlar sayfası hatası:", error);
  }, [error]);

  return (
    <div className="app-page flex min-h-[50dvh] flex-col items-center justify-center text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-xl bg-[var(--danger)]/10 text-[var(--danger)]">
        <AlertCircle className="size-7" aria-hidden="true" />
      </div>
      <h1 className="font-heading text-xl font-semibold text-foreground">Tekrar kuyruğu yüklenemedi</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Tekrar öğeleri alınırken beklenmeyen bir sorun oluştu. Lütfen tekrar deneyin.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Button type="button" size="lg" onClick={() => reset()} className="min-h-11 gap-2">
          <RotateCcw className="size-4" aria-hidden="true" />
          Yeniden Dene
        </Button>
        <Link href="/gunluk" className={`${buttonVariants({ variant: "outline", size: "lg" })} min-h-11`}>
          Günlük Çalışma
        </Link>
      </div>
    </div>
  );
}