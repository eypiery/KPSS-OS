"use client";

import Link from "next/link";
import { useActionState } from "react";
import { MailCheck, Target } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/password-policy";
import { signUp } from "./actions";
import { initialSignUpState } from "./state";

export default function KayitPage() {
  const [state, formAction, isPending] = useActionState(signUp, initialSignUpState);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      {/* giris/page.tsx ile aynı "yüzen panel" ağırlığı — bkz. o dosyadaki not. */}
      <Card className="w-full max-w-sm animate-in fade-in-0 zoom-in-95 shadow-lg duration-300 ease-[var(--ease-premium)]">
        {state.status === "check-email" ? (
          <>
            <CardHeader className="items-center text-center">
              <div className="mb-1 flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                <MailCheck className="size-5" />
              </div>
              <CardTitle className="text-2xl tracking-tight">E-postanızı kontrol edin</CardTitle>
              <CardDescription>
                Kayıt isteğiniz alındıysa, hesabınızı doğrulamak için bir e-posta gönderdik. Gelen kutunuzu (ve spam
                klasörünü) kontrol edin.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/giris" className={buttonVariants({ variant: "outline", className: "w-full" })}>
                Giriş sayfasına dön
              </Link>
            </CardContent>
          </>
        ) : (
          <>
            <CardHeader className="items-center text-center">
              <div className="mb-1 flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                <Target className="size-5" />
              </div>
              <CardTitle className="text-2xl tracking-tight">Hesap oluştur</CardTitle>
              <CardDescription>KPSS OS&apos;a kayıt olun</CardDescription>
            </CardHeader>
            <CardContent>
              <form action={formAction} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="email">E-posta</Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    disabled={isPending}
                    aria-invalid={!!state.fieldErrors?.email}
                  />
                  {state.fieldErrors?.email ? (
                    <p role="alert" className="text-sm text-danger">
                      {state.fieldErrors.email}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="password">Parola</Label>
                  <Input
                    id="password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={PASSWORD_MIN_LENGTH}
                    disabled={isPending}
                    aria-invalid={!!state.fieldErrors?.password}
                  />
                  {state.fieldErrors?.password ? (
                    <p role="alert" className="text-sm text-danger">
                      {state.fieldErrors.password}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      En az {PASSWORD_MIN_LENGTH} karakter; büyük/küçük harf, rakam ve sembol içermeli.
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="passwordConfirm">Parola (tekrar)</Label>
                  <Input
                    id="passwordConfirm"
                    name="passwordConfirm"
                    type="password"
                    autoComplete="new-password"
                    required
                    disabled={isPending}
                    aria-invalid={!!state.fieldErrors?.passwordConfirm}
                  />
                  {state.fieldErrors?.passwordConfirm ? (
                    <p role="alert" className="text-sm text-danger">
                      {state.fieldErrors.passwordConfirm}
                    </p>
                  ) : null}
                </div>
                {state.status === "error" && state.error ? (
                  <p role="alert" className="text-sm text-danger">
                    {state.error}
                  </p>
                ) : null}
                <Button type="submit" disabled={isPending} className="mt-2 w-full">
                  {isPending ? "Hesap oluşturuluyor…" : "Hesap oluştur"}
                </Button>
                <p className="text-center text-sm text-muted-foreground">
                  Zaten hesabınız var mı?{" "}
                  <Link href="/giris" className="font-medium text-foreground underline-offset-4 hover:underline">
                    Giriş yapın
                  </Link>
                </p>
              </form>
            </CardContent>
          </>
        )}
      </Card>
    </div>
  );
}
