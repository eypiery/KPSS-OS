"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, MailCheck, PanelsTopLeft, ShieldCheck, Sparkles, AlertCircle } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SocialAuthButtons } from "@/components/auth/social-auth-buttons";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/password-policy";
import { signUp } from "./actions";
import { initialSignUpState } from "./state";

export default function KayitPage() {
  const [state, formAction, isPending] = useActionState(signUp, initialSignUpState);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <main className="auth-world min-h-dvh overflow-hidden text-foreground">
      <div className="relative grid min-h-dvh lg:grid-cols-[minmax(0,1.25fr)_minmax(460px,0.8fr)]">
        <div className="auth-grid pointer-events-none absolute inset-0 opacity-50" />

        {/* Sol Kolon — KPSS-OS Değer Önermesi (Desktop) */}
        <section className="relative hidden min-h-dvh flex-col justify-between overflow-hidden px-12 py-10 lg:flex xl:px-16">
          <Brand />
          <div className="relative z-10 max-w-3xl pb-8">
            <div className="mb-6 flex items-center gap-3 text-sm font-medium text-[var(--spectrum-cyan)]">
              <span className="h-px w-12 bg-current" />
              Yeni öğrenci alanı
            </div>
            <h1 className="max-w-3xl text-6xl leading-[0.98] font-semibold text-balance xl:text-7xl">
              KPSS hazırlığını tek yerde başlat.
            </h1>
            <p className="mt-7 max-w-2xl text-lg leading-8 text-[var(--app-ink-soft)]">
              Program, günlük çalışma, tekrar, yanlışlar ve denemeler aynı ritim içinde çalışsın. Ürün büyüdüğünde topluluk, oyun ve profil alanları da aynı temel üzerinde taşınabilsin.
            </p>

            <div className="mt-12 max-w-2xl border-y border-[var(--app-line)] py-6">
              <div className="grid grid-cols-[auto_1fr] items-start gap-x-5 gap-y-5">
                {[
                  ["01", "Planı kur", "Hedefi günlere ve gerçek çalışma yüküne çevir."],
                  ["02", "Ritmi koru", "Unutma ve gecikme sinyallerini zamanında gör."],
                  ["03", "İvmeyi ölç", "Deneme ve konu verisini karara dönüştür."],
                ].map(([number, title, detail]) => (
                  <div key={number} className="contents">
                    <span className="font-mono text-xs font-semibold text-[var(--spectrum-cyan)]">{number}</span>
                    <div>
                      <div className="text-sm font-semibold text-foreground">{title}</div>
                      <p className="mt-1 text-xs text-muted-foreground leading-relaxed">{detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-3 text-xs text-muted-foreground">
            <ShieldCheck className="size-4 text-[var(--spectrum-cyan)]" aria-hidden="true" />
            E-posta doğrulamasıyla güvenli başlangıç.
          </div>
        </section>

        {/* Sağ Kolon — Kayıt ve Sosyal Kimlik Formu */}
        <section className="relative flex min-h-dvh items-center border-l border-[var(--app-soft-line)] bg-[color-mix(in_srgb,var(--app-surface)_82%,transparent)] px-5 py-8 backdrop-blur-xl sm:px-10 lg:px-12">
          <div className="mx-auto w-full max-w-md animate-[app-enter_420ms_var(--ease-premium)_both]">
            <div className="mb-10 lg:hidden"><Brand /></div>

            {state.status === "check-email" ? (
              <div className="space-y-6 animate-in fade-in-50">
                <div className="flex size-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--spectrum-cyan)_16%,var(--app-surface))] text-[var(--spectrum-cyan)] ring-1 ring-[color-mix(in_srgb,var(--spectrum-cyan)_28%,transparent)]">
                  <MailCheck className="size-7" aria-hidden="true" />
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--spectrum-cyan)]">Son adım</p>
                  <h1 className="text-3xl font-bold tracking-tight text-foreground">E-postanızı kontrol edin.</h1>
                  <p className="mt-3 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    Kayıt isteğiniz alındı. Hesabınızı doğrulamak için gelen kutunuza ve spam klasörünüze bir onay linki gönderdik.
                  </p>
                </div>
                <Link
                  href="/giris"
                  className={buttonVariants({ variant: "outline", className: "h-11 md:h-12 w-full rounded-xl gap-2 text-xs md:text-sm font-semibold" })}
                >
                  <ArrowLeft className="size-4" aria-hidden="true" /> Giriş sayfasına dön
                </Link>
              </div>
            ) : (
              <>
                {/* Header */}
                <div className="mb-8">
                  <div className="mb-5 flex size-12 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--spectrum-cyan)_16%,var(--app-surface))] text-[var(--spectrum-cyan)] ring-1 ring-[color-mix(in_srgb,var(--spectrum-cyan)_28%,transparent)]">
                    <Sparkles className="size-5" aria-hidden="true" />
                  </div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--spectrum-cyan)]">Alanını kur</p>
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground">KPSS-OS&apos;a Hoş Geldin.</h1>
                  <p className="mt-2 text-xs sm:text-sm text-muted-foreground">Kişisel KPSS çalışma merkezini başlat.</p>
                </div>

                <div className="space-y-4">
                  {/* 1. Sosyal Kayıt Butonları (Google, Facebook, Apple) */}
                  <SocialAuthButtons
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

                  {/* 2. E-posta Kayıt Formu */}
                  <form action={formAction} className="flex flex-col gap-3.5">
                    <Field label="E-posta" error={state.fieldErrors?.email}>
                      <Input
                        id="email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        placeholder="ornek@kpss-os.com"
                        required
                        disabled={isPending}
                        aria-invalid={!!state.fieldErrors?.email}
                        className="h-11 md:h-12 rounded-xl bg-[var(--app-surface-subtle)] px-4 text-xs md:text-sm"
                      />
                    </Field>

                    <Field
                      label="Parola"
                      error={state.fieldErrors?.password}
                      helper={`En az ${PASSWORD_MIN_LENGTH} karakter; büyük/küçük harf, rakam ve sembol içermeli.`}
                    >
                      <div className="relative">
                        <Input
                          id="password"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="••••••••"
                          required
                          minLength={PASSWORD_MIN_LENGTH}
                          disabled={isPending}
                          aria-invalid={!!state.fieldErrors?.password}
                          className="h-11 md:h-12 rounded-xl bg-[var(--app-surface-subtle)] px-4 pr-12 text-xs md:text-sm"
                        />
                        <PasswordToggle
                          visible={showPassword}
                          onToggle={() => setShowPassword((visible) => !visible)}
                        />
                      </div>
                    </Field>

                    <Field label="Parola (tekrar)" error={state.fieldErrors?.passwordConfirm}>
                      <Input
                        id="passwordConfirm"
                        name="passwordConfirm"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="••••••••"
                        required
                        disabled={isPending}
                        aria-invalid={!!state.fieldErrors?.passwordConfirm}
                        className="h-11 md:h-12 rounded-xl bg-[var(--app-surface-subtle)] px-4 text-xs md:text-sm"
                      />
                    </Field>

                    {state.status === "error" && state.error ? (
                      <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive">
                        <AlertCircle className="size-4 shrink-0 mt-0.5" />
                        <span>{state.error}</span>
                      </div>
                    ) : null}

                    <Button
                      type="submit"
                      disabled={isPending}
                      className="mt-1.5 h-11 md:h-12 w-full rounded-xl bg-[var(--spectrum-cyan)] text-[#071014] font-semibold shadow-sm hover:opacity-90 transition-opacity"
                    >
                      {isPending ? "Hesap oluşturuluyor…" : "Hesap oluştur"}
                      {!isPending && <ArrowRight className="size-4 ml-1.5" aria-hidden="true" />}
                    </Button>
                  </form>
                </div>

                {/* Footer Links & Privacy */}
                <div className="mt-8 space-y-4 border-t border-[var(--app-line)] pt-6 text-center">
                  <p className="text-xs text-muted-foreground">
                    Zaten hesabınız var mı?{" "}
                    <Link
                      href="/giris"
                      className="font-semibold text-foreground underline decoration-[var(--spectrum-cyan)] underline-offset-4 hover:text-[var(--spectrum-cyan)] transition-colors"
                    >
                      Giriş yapın
                    </Link>
                  </p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground/70">
                    Devam ederek Kullanım Koşulları ve Gizlilik Politikası&apos;nı kabul etmiş olursunuz.
                  </p>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function Field({
  label,
  error,
  helper,
  children,
}: {
  label: string;
  error?: string;
  helper?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={label === "E-posta" ? "email" : label === "Parola" ? "password" : "passwordConfirm"} className="text-xs font-medium">
        {label}
      </Label>
      {children}
      {error ? (
        <p role="alert" className="text-xs text-destructive font-medium">
          {error}
        </p>
      ) : helper ? (
        <p className="text-[11px] leading-relaxed text-muted-foreground/80">
          {helper}
        </p>
      ) : null}
    </div>
  );
}

function PasswordToggle({
  visible,
  onToggle,
}: {
  visible: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-[var(--app-hover)] hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      aria-label={visible ? "Parolayı gizle" : "Parolayı göster"}
    >
      {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
    </button>
  );
}

function Brand() {
  return (
    <div className="relative z-10 flex items-center gap-3">
      <div className="relative flex size-11 items-center justify-center rounded-xl bg-[var(--spectrum-cyan)] text-[#071014] shadow-[0_0_36px_color-mix(in_srgb,var(--spectrum-cyan)_24%,transparent)]">
        <PanelsTopLeft className="size-5" aria-hidden="true" />
      </div>
      <div>
        <div className="text-sm font-black text-foreground">KPSS-OS</div>
        <div className="mt-0.5 text-xs text-muted-foreground">Öğrenci alanı</div>
      </div>
    </div>
  );
}
