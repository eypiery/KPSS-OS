import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

/** Bölüm 23.3 — Global not-found.tsx. */
export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-xl font-semibold">Sayfa bulunamadı</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Aradığınız sayfa mevcut değil ya da henüz inşa edilmedi.
      </p>
      <Link href="/" className={buttonVariants({ variant: "default" })}>
        Dashboard&apos;a dön
      </Link>
    </div>
  );
}
