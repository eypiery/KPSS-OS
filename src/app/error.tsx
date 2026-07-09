"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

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
      <body className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-8 text-center text-foreground animate-in fade-in-0 duration-300 ease-[var(--ease-premium)]">
        <div className="flex size-11 items-center justify-center rounded-2xl bg-danger/10 text-danger">
          <AlertTriangle className="size-5" />
        </div>
        <h1 className="text-xl font-semibold tracking-tight">Bir şeyler ters gitti</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          Beklenmeyen bir hata oluştu. Sorun devam ederse daha sonra tekrar deneyin.
        </p>
        <Button onClick={reset}>Tekrar dene</Button>
      </body>
    </html>
  );
}
