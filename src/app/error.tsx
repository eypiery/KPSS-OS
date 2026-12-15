"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

/**
 * Bölüm 23.3 — Global error.tsx. `error.message` doğrudan kullanıcıya
 * gösterilmez (DB/Supabase hata detayı sızdırabilir) — yalnızca konsola
 * loglanır, ekranda sabit genel bir mesaj gösterilir.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="tr" className="dark">
      <body className="bg-background text-foreground antialiased">
        <main className="flex min-h-dvh w-full items-center justify-center px-5 py-10">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-[var(--app-shadow)] sm:p-8">
            <div
              className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl border border-[color-mix(in_srgb,var(--danger)_30%,var(--border))] bg-[color-mix(in_srgb,var(--danger)_12%,var(--card))] text-danger"
              aria-hidden="true"
            >
              <AlertTriangle className="size-6" />
            </div>
            <p className="mb-1.5 text-xs font-semibold text-danger">Sistem uyarısı</p>
            <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
              Bir şeyler ters gitti
            </h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Beklenmeyen bir hata oluştu. Sorun devam ederse daha sonra tekrar deneyin.
            </p>
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button
                type="button"
                size="lg"
                onClick={reset}
                data-primary-action="true"
                className="h-11 w-full gap-2 sm:w-auto"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                <span>Tekrar dene</span>
              </Button>
              <Link
                href="/"
                className={buttonVariants({
                  variant: "outline",
                  size: "lg",
                  className: "h-11 w-full gap-2 sm:w-auto",
                })}
              >
                <Home className="size-4" aria-hidden="true" />
                <span>Ana sayfaya dön</span>
              </Link>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
