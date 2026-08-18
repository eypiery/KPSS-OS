"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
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
  const [message, setMessage] = useState<string | null>(null);

  const mutation = useMutation({ mutationFn: changePassword });

  async function handleSubmit() {
    setMessage(null);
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
      setMessage("Parola değiştirildi.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } else {
      setMessage(result.error);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <Label htmlFor="current-password">Mevcut Parola</Label>
        <Input
          id="current-password"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
        />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="new-password">Yeni Parola</Label>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="confirm-password">Yeni Parola (Tekrar)</Label>
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button
          type="button"
          onClick={handleSubmit}
          disabled={mutation.isPending || !currentPassword || !newPassword || !confirmPassword}
        >
          {mutation.isPending ? "Değiştiriliyor…" : "Parolayı Değiştir"}
        </Button>
        {message && <span className="text-sm text-muted-foreground">{message}</span>}
      </div>
    </div>
  );
}
