"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { passwordSchema } from "@/lib/auth/password-policy";
import { changePassword } from "@/actions/settings";

/**
 * Bölüm 6.13 "Şifre değiştirme". Parola hiçbir yerde loglanmaz (yalnızca
 * form state + server action gövdesi).
 *
 * Red Team Wave 1 — C-05: `currentPassword` alanı eklendi (server action
 * artık `updateUser` çağrısından ÖNCE bunu `signInWithPassword` ile
 * doğruluyor — bkz. `actions/settings.ts`). Client-side ön-kontrol artık
 * `passwordSchema`yı (kayıt formuyla AYNI politika) kullanıyor — eskiden
 * yalnızca 8 karakter kontrol ediliyordu, sunucudaki eski (daha zayıf) şemayla
 * tutarlıydı ama gerçek politikadan zayıftı.
 */
export function PasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const mutation = useMutation({ mutationFn: changePassword });

  async function handleSubmit() {
    setMessage(null);
    setIsSuccess(false);
    // Bölüm 26.2 "çift-taraflı Zod" — sunucu (`changePasswordSchema`) zaten
    // gerçek politikayı uyguluyor; burada aynı kontrol client-side'da erken
    // tekrarlanır ki kullanıcı round-trip beklemeden anında görsün.
    const policyCheck = passwordSchema.safeParse(newPassword);
    if (!policyCheck.success) {
      setMessage(policyCheck.error.issues[0]?.message ?? "Parola politikaya uymuyor.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage("Yeni parolalar eşleşmiyor.");
      return;
    }
    const result = await mutation.mutateAsync({ currentPassword, newPassword, confirmNewPassword: confirmPassword });
    if (result.ok) {
      setIsSuccess(true);
      setMessage("Parola değiştirildi.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } else {
      setMessage(result.error);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h3 className="font-heading text-sm font-semibold text-foreground">Parola Değiştir</h3>
      <div className="flex flex-col gap-2">
        <Label htmlFor="current-password">Mevcut Parola</Label>
        <div className="relative">
          <Input
            id="current-password"
            type={showCurrent ? "text" : "password"}
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="pr-11"
          />
          <button
            type="button"
            onClick={() => setShowCurrent((v) => !v)}
            aria-label={showCurrent ? "Mevcut parolayı gizle" : "Mevcut parolayı göster"}
            className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {showCurrent ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
          </button>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="new-password">Yeni Parola</Label>
          <div className="relative">
            <Input
              id="new-password"
              type={showNew ? "text" : "password"}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="pr-11"
            />
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              aria-label={showNew ? "Yeni parolayı gizle" : "Yeni parolayı göster"}
              className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {showNew ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="confirm-password">Yeni Parola (Tekrar)</Label>
          <div className="relative">
            <Input
              id="confirm-password"
              type={showConfirm ? "text" : "password"}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="pr-11"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              aria-label={showConfirm ? "Tekrar parolayı gizle" : "Tekrar parolayı göster"}
              className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {showConfirm ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          onClick={handleSubmit}
          disabled={mutation.isPending || !currentPassword || !newPassword || !confirmPassword}
          className="min-h-11 sm:min-h-10"
        >
          {mutation.isPending ? "Değiştiriliyor…" : "Parolayı Değiştir"}
        </Button>
        {message && (
          <span
            role={isSuccess ? "status" : "alert"}
            className={`text-sm font-medium ${isSuccess ? "text-success" : "text-danger"}`}
          >
            {message}
          </span>
        )}
      </div>
    </div>
  );
}
