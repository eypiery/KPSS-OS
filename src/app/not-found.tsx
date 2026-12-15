import Link from "next/link";
import { Compass, Home } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** Bölüm 23.3 — Global not-found.tsx. */
export default function NotFound() {
  return (
    <main className="auth-world flex min-h-dvh w-full items-center justify-center px-5 py-10 text-foreground">
      <div className="w-full max-w-md rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-6 text-center shadow-[var(--app-shadow)] sm:p-8">
        <div
          className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] text-[var(--primary)]"
          aria-hidden="true"
        >
          <Compass className="size-6" />
        </div>
        <p className="mb-1.5 font-mono text-xs font-semibold tracking-wider text-muted-foreground tabular-nums">
          404
        </p>
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
          Sayfa bulunamadı
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Aradığınız sayfa mevcut değil veya adresi değişmiş olabilir.
        </p>
        <div className="mt-6">
          <Link
            href="/"
            data-primary-action="true"
            className={buttonVariants({
              variant: "default",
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
  );
}
