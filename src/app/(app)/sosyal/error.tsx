"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function SocialError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="app-page">
      <section className="mx-auto max-w-2xl border-l-2 border-danger bg-[color-mix(in_srgb,var(--app-surface)_74%,transparent)] p-6">
        <div className="mb-4 flex size-10 items-center justify-center rounded-lg bg-danger/10 text-danger">
          <AlertTriangle className="size-5" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-semibold">Sosyal alan açılmadı.</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Akış yüklenirken beklenmeyen bir hata oluştu. Sayfadan çıkmadan yeniden deneyebilirsin.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button type="button" onClick={reset}>
            <RotateCcw className="size-4" aria-hidden="true" />
            Yeniden dene
          </Button>
          <Link href="/">
            <Button type="button" variant="outline">Home</Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
