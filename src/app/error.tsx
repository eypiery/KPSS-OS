"use client";

import { Button } from "@/components/ui/button";

/** Bölüm 23.3 — Global error.tsx. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="tr" className="dark">
      <body className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-8 text-center text-foreground">
        <h1 className="text-xl font-semibold">Bir şeyler ters gitti</h1>
        <p className="max-w-sm text-sm text-muted-foreground">{error.message}</p>
        <Button onClick={reset}>Tekrar dene</Button>
      </body>
    </html>
  );
}
