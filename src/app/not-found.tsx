import Link from "next/link";
import { Compass } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** Bölüm 23.3 — Global not-found.tsx. */
export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center animate-in fade-in-0 duration-300 ease-[var(--ease-premium)]">
      <div className="flex size-11 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
        <Compass className="size-5" />
      </div>
      <h1 className="text-xl font-semibold tracking-tight">Sayfa bulunamadı</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Aradığınız sayfa mevcut değil ya da henüz inşa edilmedi.
      </p>
      <Link href="/" className={buttonVariants({ variant: "default" })}>
        Dashboard&apos;a dön
      </Link>
    </div>
  );
}
