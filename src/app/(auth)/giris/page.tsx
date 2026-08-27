"use client";

import { Suspense, useActionState, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Focus, LockKeyhole, PanelsTopLeft, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SocialAuthButtons } from "@/components/auth/social-auth-buttons";
import { signIn, type SignInState } from "./actions";

const initialState: SignInState = { ok: true };

const SIGNALS = [
  { label: "Plan", detail: "Bugünkü çalışma", color: "var(--spectrum-amber)" },
  { label: "Hafıza", detail: "Tekrarlar", color: "var(--spectrum-cyan)" },
  { label: "İvme", detail: "Denemeler", color: "var(--spectrum-indigo)" },
] as const;

export default function GirisPage() {
  return (
    <Suspense fallback={null}>
      <GirisForm />
    </Suspense>
  );
}

function GirisForm() {
  const [state, formAction, isPending] = useActionState(signIn, initialState);
  const searchParams = useSearchParams();
  const hataParam = searchParams.get("hata");
  const nextParam = searchParams.get("next");
  const dogrulamaHatasi = hataParam === "dogrulama";
  const oauthHatasi = hataParam === "oauth";
  const [showPassword, setShowPassword] = useState(false);

  return (
    <main className="auth-world min-h-dvh overflow-hidden text-foreground">
      <div className="relative grid min-h-dvh lg:grid-cols-[minmax(0,1.25fr)_minmax(440px,0.8fr)]">
        <div className="auth-grid pointer-events-none absolute inset-0 opacity-50" />

        {/* Sol Kolon — KPSS-OS Marka ve Değer Önermesi (Desktop) */}
        <section className="relative hidden min-h-dvh flex-col justify-between overflow-hidden px-12 py-10 lg:flex xl:px-16">
          <Brand />

          <div className="relative z-10 max-w-3xl pb-10">
            <div className="mb-7 flex items-center gap-3 text-sm font-medium text-[var(--section-accent)]">
              <span className="h-px w-12 bg-current" />
              KPSS için kişisel öğrenci alanı
            </div>
            <h1 className="max-w-3xl text-6xl leading-[0.98] font-semibold text-balance xl:text-7xl">
              Her girişte sıradaki çalışma net olsun.
            </h1>
            <p className="mt-7 max-w-2xl text-lg leading-8 text-[var(--app-ink-soft)]">
              Planını, tekrarlarını ve deneme sinyallerini tek bir sakin alanda topla. KPSS-OS bugün çalışmayı taşır; yarın topluluk, oyun ve kimlik katmanlarına yer bırakır.
            </p>

            <div className="mt-12 grid max-w-2xl grid-cols-3 gap-0 border-y border-[var(--app-line)]">
              {SIGNALS.map((signal, index) => (
                <div key={signal.label} className="relative px-5 py-5 first:pl-0">
                  {index > 0 ? <span className="absolute inset-y-5 left-0 w-px bg-[var(--app-line)]" /> : null}
                  <span className="mb-4 block size-2 rounded-full" style={{ backgroundColor: signal.color }} />
                  <div className="text-sm font-semibold">{signal.label}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{signal.detail}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-3 text-xs text-muted-foreground">
            <Focus className="size-4 text-[var(--section-accent)]" aria-hidden="true" />
            Bir sonraki doğru işe odaklan.
          </div>
        </section>

        {/* Sağ Kolon — Giriş ve Sosyal Kimlik Formu */}
        <section className="relative flex min-h-dvh items-center border-l border-[var(--app-soft-line)] bg-[color-mix(in_srgb,var(--app-surface)_82%,transparent)] px-5 py-8 backdrop-blur-xl sm:px-10 lg:px-12">
          <div className="mx-auto w-full max-w-md animate-[app-enter_420ms_var(--ease-premium)_both]">
            <div className="mb-10 lg:hidden"><Brand /></div>

            {/* Header */}
            <div className="mb-8">
              <div className="mb-5 flex size-12 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--section-accent)_16%,var(--app-surface))] text-[var(--section-accent)] ring-1 ring-[color-mix(in_srgb,var(--section-accent)_28%,transparent)]">
                <LockKeyhole className="size-5" aria-hidden="true" />
              </div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--section-accent)]">Oturumu aç</p>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground">Alanına dön.</h2>
              <p className="mt-2 text-xs sm:text-sm text-muted-foreground">Bugünkü çalışma planın kaldığın yerden hazır.</p>
            </div>

            {/* Hata Bildirimleri */}
            {dogrulamaHatasi && (
              <div role="alert" className="mb-6 flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/10 p-3.5 text-xs text-destructive leading-relaxed">
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>Doğrulama linki geçersiz veya süresi dolmuş. Lütfen yeniden giriş yapın ya da yeni bir doğrulama e-postası isteyin.</span>
              </div>
            )}

            {oauthHatasi && (
              <div role="alert" className="mb-6 flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/10 p-3.5 text-xs text-destructive leading-relaxed">
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>Sosyal hesapla giriş tamamlanamadı. Lütfen tekrar deneyin veya e-posta ile giriş yapın.</span>
              </div>
            )}

            {/* 1. Sosyal Giriş Butonları (Google, Facebook, Apple) */}
            <div className="space-y-4">
              <SocialAuthButtons
                nextPath={nextParam}
                disabled={isPending}
              />

              {/* Ayırıcı */}
              <div className="relative flex items-center py-2">
                <span className="flex-1 border-t border-[var(--app-line)]" />
                <span className="px-3 text-[11px] font-medium text-muted-foreground/80 uppercase tracking-wider">
                  veya e-posta ile
                </span>
                <span className="flex-1 border-t border-[var(--app-line)]" />
              </div>

              {/* 2. E-posta ve Parola Formu */}
              <form action={formAction} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="email" className="text-xs font-medium">E-posta</Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="ornek@kpss-os.com"
                    required
                    disabled={isPending}
                    className="h-11 md:h-12 rounded-xl bg-[var(--app-surface-subtle)] px-4 text-xs md:text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password" className="text-xs font-medium">Parola</Label>
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="••••••••"
                      required
                      disabled={isPending}
                      className="h-11 md:h-12 rounded-xl bg-[var(--app-surface-subtle)] px-4 pr-12 text-xs md:text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-[var(--app-hover)] hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                      aria-label={showPassword ? "Parolayı gizle" : "Parolayı göster"}
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                {state.error ? (
                  <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive">
                    <AlertCircle className="size-4 shrink-0 mt-0.5" />
                    <span>{state.error}</span>
                  </div>
                ) : null}

                <Button
                  type="submit"
                  disabled={isPending}
                  className="mt-1 h-11 md:h-12 w-full rounded-xl bg-[var(--section-accent)] text-black font-semibold shadow-sm hover:opacity-90 transition-opacity"
                >
                  {isPending ? "Giriş yapılıyor…" : "Giriş yap"}
                  {!isPending && <ArrowRight className="size-4 ml-1.5" aria-hidden="true" />}
                </Button>
              </form>
            </div>

            {/* Footer Links & Privacy */}
            <div className="mt-8 space-y-4 border-t border-[var(--app-line)] pt-6 text-center">
              <p className="text-xs text-muted-foreground">
                Hesabınız yok mu?{" "}
                <Link
                  href="/kayit"
                  className="font-semibold text-foreground underline decoration-[var(--section-accent)] underline-offset-4 hover:text-[var(--section-accent)] transition-colors"
                >
                  Kayıt olun
                </Link>
              </p>
              <p className="text-[11px] leading-relaxed text-muted-foreground/70">
                Devam ederek Kullanım Koşulları ve Gizlilik Politikası&apos;nı kabul etmiş olursunuz.
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function Brand() {
  return (
    <div className="relative z-10 flex items-center gap-3">
      <div className="relative flex size-11 items-center justify-center rounded-xl bg-[var(--section-accent)] text-[#071014] shadow-[0_0_36px_color-mix(in_srgb,var(--section-accent)_24%,transparent)]">
        <PanelsTopLeft className="size-5" aria-hidden="true" />
      </div>
      <div>
        <div className="text-sm font-black text-foreground">KPSS-OS</div>
        <div className="mt-0.5 text-xs text-muted-foreground">Öğrenci alanı</div>
      </div>
    </div>
  );
}
