"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AyarlarError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Ayarlar sayfası hatası:", error);
  }, [error]);

  return (
    <div className="app-page flex min-h-[50dvh] flex-col items-center justify-center">
      <section className="w-full max-w-lg rounded-xl bg-card p-6 text-center shadow-[var(--app-shadow)] ring-1 ring-[var(--app-soft-line)] sm:p-8">
        <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--danger)_12%,var(--app-surface))] text-danger">
          <AlertCircle className="size-7" aria-hidden="true" />
        </div>
        <h1 className="font-heading text-xl font-semibold text-foreground">Ayarlar yüklenemedi</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Ayarlar alınırken beklenmeyen bir sorun oluştu. Lütfen yeniden dene.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button type="button" size="lg" onClick={() => reset()} data-primary-action className="min-h-11 gap-2">
            <RotateCcw className="size-4" aria-hidden="true" />
            Yeniden dene
          </Button>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            Ana sayfa
          </Link>
        </div>
      </section>
    </div>
  );
}
