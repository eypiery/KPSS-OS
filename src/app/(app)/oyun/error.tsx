"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function OyunError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Oyun sayfa hatası:", error);
  }, [error]);

  return (
    <div className="app-page flex flex-col items-start gap-4">
      <div className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <AlertCircle className="size-6" aria-hidden />
      </div>
      <h1 className="text-lg font-semibold">Oyun alanı yüklenemedi</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        Soru havuzu hazırlanırken beklenmeyen bir sorun oluştu. Tekrar denemek turu etkilemez.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => reset()} className="min-h-10 gap-2 px-4">
          <RotateCcw className="size-4" aria-hidden />
          Yeniden dene
        </Button>
        <Link href="/" className={cn(buttonVariants({ variant: "outline" }), "min-h-10 px-4")}>
          Ana sayfa
        </Link>
      </div>
    </div>
  );
}
