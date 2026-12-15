"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  MailCheck,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/auth/auth-shell";
import { SocialAuthButtons } from "@/components/auth/social-auth-buttons";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/password-policy";
import { signUp } from "./actions";
import { initialSignUpState } from "./state";

const STEPS = [
  ["01", "Planı kur", "Hedefi günlere ve gerçek çalışma yüküne çevir."],
  ["02", "Ritmi koru", "Unutma ve gecikme sinyallerini zamanında gör."],
  ["03", "İvmeyi ölç", "Deneme ve konu verisini karara dönüştür."],
] as const;

export default function KayitPage() {
  const [state, formAction, isPending] = useActionState(signUp, initialSignUpState);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <AuthShell
      eyebrow="Yeni öğrenci alanı"
      headline="KPSS hazırlığını tek yerde başlat."
      description="Program, günlük çalışma, tekrar, yanlışlar ve denemeler aynı ritim içinde çalışsın. Ürün büyüdüğünde topluluk, oyun ve profil alanları da aynı temel üzerinde taşınabilsin."
      highlights={
        <div className="mt-10 border-y border-[var(--app-line)] py-6">
          <div className="grid grid-cols-[auto_1fr] items-start gap-x-5 gap-y-5">
            {STEPS.map(([number, title, detail]) => (
              <div key={number} className="contents">
                <span className="font-mono text-xs font-semibold text-[var(--primary)] tabular-nums">
                  {number}
                </span>
                <div>
                  <div className="text-sm font-semibold text-foreground">{title}</div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      }
      footerIcon={<ShieldCheck className="size-4 text-[var(--primary)]" aria-hidden="true" />}
      footerText="E-posta doğrulamasıyla güvenli başlangıç."
    >
      {state.status === "check-email" ? (
        <div className="space-y-6">
          <div className="flex size-12 items-center justify-center rounded-xl border border-[color-mix(in_srgb,var(--success)_30%,var(--app-line))] bg-[color-mix(in_srgb,var(--success)_12%,var(--app-surface))] text-[var(--success)]">
            <MailCheck className="size-6" aria-hidden="true" />
          </div>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[var(--success)]">Son adım</p>
            <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground">
              E-postanızı kontrol edin.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Kayıt isteğiniz alındı. Hesabınızı doğrulamak için gelen kutunuza ve spam klasörünüze bir onay linki gönderdik.
            </p>
          </div>
          <Link
            href="/giris"
            data-primary-action="true"
            className={buttonVariants({
              variant: "outline",
              size: "lg",
              className: "h-11 w-full rounded-lg font-semibold",
            })}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Giriş sayfasına dön</span>
          </Link>
        </div>
      ) : (
        <>
          {/* Başlık */}
          <div className="mb-7">
            <div className="mb-4 flex size-11 items-center justify-center rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] text-[var(--primary)]">
              <Sparkles className="size-5" aria-hidden="true" />
            </div>
            <p className="mb-1.5 text-xs font-semibold text-[var(--primary)]">Alanını kur</p>
            <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              KPSS-OS&apos;a Hoş Geldin.
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Kişisel KPSS çalışma merkezini başlat.
            </p>
          </div>

          <div className="space-y-4">
            {/* Sosyal Kayıt Butonları */}
            <SocialAuthButtons disabled={isPending} />

            {/* Ayırıcı */}
            <div className="relative flex items-center py-2">
              <span className="flex-1 border-t border-[var(--app-line)]" aria-hidden="true" />
              <span className="px-3 text-xs font-medium text-muted-foreground">
                veya e-posta ile
              </span>
              <span className="flex-1 border-t border-[var(--app-line)]" aria-hidden="true" />
            </div>

            {/* E-posta Kayıt Formu */}
            <form action={formAction} className="flex flex-col gap-4">
              <Field
                inputId="email"
                feedbackId="email-feedback"
                label="E-posta"
                error={state.fieldErrors?.email}
              >
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="ornek@kpss-os.com"
                  required
                  disabled={isPending}
                  aria-invalid={!!state.fieldErrors?.email}
                  aria-describedby={state.fieldErrors?.email ? "email-feedback" : undefined}
                  className="h-11 rounded-lg px-3.5"
                />
              </Field>

              <Field
                inputId="password"
                feedbackId="password-feedback"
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
                    aria-describedby="password-feedback"
                    className="h-11 rounded-lg px-3.5 pr-12"
                  />
                  <PasswordToggle
                    visible={showPassword}
                    onToggle={() => setShowPassword((visible) => !visible)}
                  />
                </div>
              </Field>

              <Field
                inputId="passwordConfirm"
                feedbackId="passwordConfirm-feedback"
                label="Parola (tekrar)"
                error={state.fieldErrors?.passwordConfirm}
              >
                <Input
                  id="passwordConfirm"
                  name="passwordConfirm"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  required
                  disabled={isPending}
                  aria-invalid={!!state.fieldErrors?.passwordConfirm}
                  aria-describedby={
                    state.fieldErrors?.passwordConfirm ? "passwordConfirm-feedback" : undefined
                  }
                  className="h-11 rounded-lg px-3.5"
                />
              </Field>

              {state.status === "error" && state.error ? (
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
                <span>{isPending ? "Hesap oluşturuluyor…" : "Hesap oluştur"}</span>
                {!isPending ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
              </Button>
            </form>
          </div>

          {/* Alt Bağlantılar & Yasal Bildirim (OA-5) */}
          <div className="mt-8 space-y-4 border-t border-[var(--app-line)] pt-6 text-center">
            <p className="text-sm text-muted-foreground">
              Zaten hesabınız var mı?{" "}
              <Link
                href="/giris"
                className="font-semibold text-foreground underline decoration-[var(--primary)] underline-offset-4 transition-colors duration-[var(--motion-duration-fast)] hover:text-[var(--primary)] focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Giriş yapın
              </Link>
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Devam ederek Kullanım Koşulları ve Gizlilik Politikası&apos;nı kabul etmiş olursunuz.
            </p>
          </div>
        </>
      )}
    </AuthShell>
  );
}

function Field({
  inputId,
  feedbackId,
  label,
  error,
  helper,
  children,
}: {
  inputId: string;
  feedbackId: string;
  label: string;
  error?: string;
  helper?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={inputId} className="text-sm font-medium text-foreground">
        {label}
      </Label>
      {children}
      {error ? (
        <p id={feedbackId} role="alert" className="text-xs font-medium text-[var(--danger)]">
          {error}
        </p>
      ) : helper ? (
        <p id={feedbackId} className="text-xs leading-relaxed text-muted-foreground">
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
      className="absolute top-1/2 right-1.5 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-[var(--motion-duration-fast)] hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40"
      aria-label={visible ? "Parolayı gizle" : "Parolayı göster"}
      aria-pressed={visible}
    >
      {visible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
    </button>
  );
}
