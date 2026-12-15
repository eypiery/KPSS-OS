import type { ReactNode } from "react";
import { PanelsTopLeft } from "lucide-react";

type AuthShellProps = {
  eyebrow: string;
  headline: string;
  description: string;
  highlights: ReactNode;
  footerIcon: ReactNode;
  footerText: string;
  children: ReactNode;
};

export function AuthShell({
  eyebrow,
  headline,
  description,
  highlights,
  footerIcon,
  footerText,
  children,
}: AuthShellProps) {
  return (
    <main className="auth-world min-h-dvh overflow-x-clip text-foreground">
      <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.16fr)_minmax(440px,0.84fr)]">
        {/* Masaüstü Sol Kolon — Sakin Çalışma Masası Bağlamı (opak düz yüzey) */}
        <aside
          aria-label="KPSS-OS tanıtımı"
          className="hidden min-h-dvh flex-col justify-between bg-[var(--app-canvas)] px-12 py-10 lg:flex xl:px-16"
        >
          <AuthBrand />

          <div className="max-w-2xl py-8">
            <div className="mb-6 flex items-center gap-3 text-sm font-semibold text-[var(--primary)]">
              <span className="h-px w-10 bg-current" aria-hidden="true" />
              <span>{eyebrow}</span>
            </div>
            <p className="font-heading text-4xl leading-[1.06] font-semibold tracking-tight text-balance text-foreground xl:text-5xl">
              {headline}
            </p>
            <p className="mt-5 max-w-[54ch] text-base leading-7 text-muted-foreground">
              {description}
            </p>

            {highlights}
          </div>

          <div className="flex items-center gap-2.5 text-xs font-medium text-muted-foreground">
            {footerIcon}
            <span>{footerText}</span>
          </div>
        </aside>

        {/* Sağ Kolon — Odaklı Kimlik Doğrulama Yüzeyi (opak düz yüzey, bulanıklık yok) */}
        <section className="flex min-h-dvh items-center justify-center bg-[var(--app-surface)] px-5 py-8 sm:px-10 lg:border-l lg:border-[var(--app-line)] lg:px-12">
          <div className="mx-auto w-full max-w-md">
            <div className="mb-8 flex items-center justify-between border-b border-[var(--app-soft-line)] pb-5 lg:hidden">
              <AuthBrand />
            </div>
            {children}
          </div>
        </section>
      </div>
    </main>
  );
}

export function AuthBrand() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <PanelsTopLeft className="size-5" aria-hidden="true" />
      </div>
      <div>
        <div className="font-heading text-sm font-bold tracking-tight text-foreground">
          KPSS-OS
        </div>
        <div className="text-xs text-muted-foreground">Öğrenci alanı</div>
      </div>
    </div>
  );
}
