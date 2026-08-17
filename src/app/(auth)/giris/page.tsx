"use client";

import { Suspense, useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, type SignInState } from "./actions";

const initialState: SignInState = { ok: true };

/**
 * P1-Eb — `/auth/confirm`'ün geçersiz/süresi dolmuş token dalı buraya
 * `?hata=dogrulama` ile yönlendirir (bkz. `auth/confirm/route.ts`).
 * `useSearchParams()` bir Suspense sınırı gerektirir (Next.js static-shell
 * kuralı) — bu yüzden asıl form ayrı bir alt bileşene taşındı.
 */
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
  const dogrulamaHatasi = searchParams.get("hata") === "dogrulama";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      {/*
       * Bu kart bir backdrop/dialog'un arkasında durmuyor — düz sayfa
       * arka planı üzerinde tek başına yüzen bir panel. Sistemdeki diğer
       * "yüzen panel"ler (Popover/Select/Combobox) de tam bu yüzden shadow
       * taşıyor (Card/Dialog taşımaz — onlar zaten bir backdrop'un arkasında
       * durur, bkz. Bölüm 13.1); ağırlık Sheet'inkiyle (shadow-lg) aynı —
       * ayrı bir "giriş ekranı" ölçüsü icat edilmedi.
       */}
      <Card className="w-full max-w-sm animate-in fade-in-0 zoom-in-95 shadow-lg duration-300 ease-[var(--ease-premium)]">
        <CardHeader className="items-center text-center">
          <div className="mb-1 flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <Target className="size-5" />
          </div>
          <CardTitle className="text-2xl tracking-tight">KPSS OS</CardTitle>
          <CardDescription>Kişisel KPSS Hazırlık İşletim Sistemi</CardDescription>
        </CardHeader>
        <CardContent>
          {dogrulamaHatasi ? (
            <p role="alert" className="mb-4 text-sm text-danger">
              Doğrulama linki geçersiz veya süresi dolmuş. Lütfen tekrar kayıt olun ya da yeni bir doğrulama e-postası
              isteyin.
            </p>
          ) : null}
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
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Parola</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                disabled={isPending}
              />
            </div>
            {state.error ? (
              <p role="alert" className="text-sm text-danger">
                {state.error}
              </p>
            ) : null}
            <Button type="submit" disabled={isPending} className="mt-2 w-full">
              {isPending ? "Giriş yapılıyor…" : "Giriş yap"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
