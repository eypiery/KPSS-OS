"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

export default function NotlarError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Çalışma notları sayfa hatası:", error);
  }, [error]);

  return (
    <div className="app-page flex min-h-[55vh] flex-col items-center justify-center text-center">
      <div className="flex max-w-md flex-col items-center rounded-xl bg-card p-7 ring-1 ring-[var(--app-soft-line)]">
        <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
          <AlertCircle className="size-6" aria-hidden="true" />
        </div>
        <h1 className="font-heading text-xl font-semibold text-foreground">Çalışma notları yüklenemedi</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Ders içeriği okunurken beklenmeyen bir sorun oluştu. Sayfayı yeniden deneyebilir veya ders listesine dönebilirsin.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button type="button" onClick={() => reset()} className="min-h-11 sm:min-h-9">
            <RotateCcw className="size-4" aria-hidden="true" />
            <span>Yeniden dene</span>
          </Button>
          <Link
            href="/notlar"
            className={`${buttonVariants({ variant: "outline" })} min-h-11 sm:min-h-9`}
          >
            Ders listesine dön
          </Link>
        </div>
      </div>
    </div>
  );
}
