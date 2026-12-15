"use client";

import { Suspense, useActionState, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, Eye, EyeOff, Focus, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/auth/auth-shell";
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
    <AuthShell
      eyebrow="KPSS için kişisel öğrenci alanı"
      headline="Her girişte sıradaki çalışma net olsun."
      description="Planını, tekrarlarını ve deneme sinyallerini tek bir sakin alanda topla. KPSS-OS bugün çalışmayı taşır; yarın topluluk, oyun ve kimlik katmanlarına yer bırakır."
      highlights={
        <div className="mt-10 grid grid-cols-3 border-y border-[var(--app-line)]">
          {SIGNALS.map((signal, index) => (
            <div key={signal.label} className="relative px-5 py-5 first:pl-0">
              {index > 0 ? (
                <span className="absolute inset-y-5 left-0 w-px bg-[var(--app-line)]" aria-hidden="true" />
              ) : null}
              <span
                className="mb-3 block size-2 rounded-full"
                style={{ backgroundColor: signal.color }}
                aria-hidden="true"
              />
              <div className="text-sm font-semibold text-foreground">{signal.label}</div>
              <div className="mt-1 text-xs text-muted-foreground">{signal.detail}</div>
            </div>
          ))}
        </div>
      }
      footerIcon={<Focus className="size-4 text-[var(--primary)]" aria-hidden="true" />}
      footerText="Bir sonraki doğru işe odaklan."
    >
      {/* Başlık */}
      <div className="mb-7">
        <div className="mb-4 flex size-11 items-center justify-center rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] text-[var(--primary)]">
          <LockKeyhole className="size-5" aria-hidden="true" />
        </div>
        <p className="mb-1.5 text-xs font-semibold text-[var(--primary)]">Oturumu aç</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Alanına dön.
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Bugünkü çalışma planın kaldığın yerden hazır.
        </p>
      </div>

      {/* Hata Bildirimleri */}
      {dogrulamaHatasi ? (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-lg border border-[color-mix(in_srgb,var(--danger)_30%,var(--app-line))] bg-[color-mix(in_srgb,var(--danger)_10%,var(--app-surface))] p-3.5 text-sm leading-relaxed text-[var(--danger)]"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Doğrulama linki geçersiz veya süresi dolmuş. Lütfen yeniden giriş yapın ya da yeni bir doğrulama e-postası isteyin.
          </span>
        </div>
      ) : null}

      {oauthHatasi ? (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-lg border border-[color-mix(in_srgb,var(--danger)_30%,var(--app-line))] bg-[color-mix(in_srgb,var(--danger)_10%,var(--app-surface))] p-3.5 text-sm leading-relaxed text-[var(--danger)]"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Sosyal hesapla giriş tamamlanamadı. Lütfen tekrar deneyin veya e-posta ile giriş yapın.
          </span>
        </div>
      ) : null}

      {/* Kimlik Doğrulama Akışı */}
      <div className="space-y-4">
        <SocialAuthButtons nextPath={nextParam} disabled={isPending} />

        {/* Ayırıcı */}
        <div className="relative flex items-center py-2">
          <span className="flex-1 border-t border-[var(--app-line)]" aria-hidden="true" />
          <span className="px-3 text-xs font-medium text-muted-foreground">
            veya e-posta ile
          </span>
          <span className="flex-1 border-t border-[var(--app-line)]" aria-hidden="true" />
        </div>

        {/* E-posta ve Parola Formu */}
        <form action={formAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email" className="text-sm font-medium text-foreground">
              E-posta
            </Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="ornek@kpss-os.com"
              required
              disabled={isPending}
              aria-invalid={state.ok === false && Boolean(state.error)}
              className="h-11 rounded-lg px-3.5"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password" className="text-sm font-medium text-foreground">
              Parola
            </Label>
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="••••••••"
                required
                disabled={isPending}
                aria-invalid={state.ok === false && Boolean(state.error)}
                className="h-11 rounded-lg px-3.5 pr-12"
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                className="absolute top-1/2 right-1.5 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-[var(--motion-duration-fast)] hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40"
                aria-label={showPassword ? "Parolayı gizle" : "Parolayı göster"}
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <EyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {state.error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[color-mix(in_srgb,var(--danger)_30%,var(--app-line))] bg-[color-mix(in_srgb,var(--danger)_10%,var(--app-surface))] p-3 text-sm leading-relaxed text-[var(--danger)]"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{state.error}</span>
            </div>
          ) : null}

          <Button
            type="submit"
            size="lg"
            disabled={isPending}
            data-primary-action="true"
            className="mt-1 h-11 w-full rounded-lg font-semibold"
          >
            <span>{isPending ? "Giriş yapılıyor…" : "Giriş yap"}</span>
            {!isPending ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
          </Button>
        </form>
      </div>

      {/* Alt Bağlantılar & Yasal Bildirim (OA-5) */}
      <div className="mt-8 space-y-4 border-t border-[var(--app-line)] pt-6 text-center">
        <p className="text-sm text-muted-foreground">
          Hesabınız yok mu?{" "}
          <Link
            href="/kayit"
            className="font-semibold text-foreground underline decoration-[var(--primary)] underline-offset-4 transition-colors duration-[var(--motion-duration-fast)] hover:text-[var(--primary)] focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Kayıt olun
          </Link>
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Devam ederek Kullanım Koşulları ve Gizlilik Politikası&apos;nı kabul etmiş olursunuz.
        </p>
      </div>
    </AuthShell>
  );
}
