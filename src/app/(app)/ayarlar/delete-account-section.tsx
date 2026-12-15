"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { deleteAccount } from "@/actions/account";

/**
 * Phase 1 Exit Gate #1 — self-service hesap silme. Silinecek kullanıcı
 * server action içinde oturumdan çözülür; bu component'ten hiçbir id
 * gönderilmez (yalnızca onay tetikler).
 *
 * Onay mekanizması: kullanıcı kendi e-postasını harfiyen yazmadan "Kalıcı
 * Olarak Sil" butonu aktif olmaz. Bu, parola YENİDEN GİRİŞİ (fresh
 * re-authentication) DEĞİLDİR — yalnızca kasıtlı/yanlışlıkla-tıklama
 * karşıtı bir client-side confirmation. Fresh re-auth Phase 1 kapsamı
 * dışında bırakıldı (bkz. final rapor "Remaining Debt").
 */
export function DeleteAccountSection({ email }: { email: string | null }) {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({ mutationFn: deleteAccount });

  const confirmed = !!email && confirmText.trim().toLowerCase() === email.trim().toLowerCase();

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setConfirmText("");
      setError(null);
    }
  }

  async function handleDelete() {
    if (!confirmed || mutation.isPending) return;
    setError(null);
    const result = await mutation.mutateAsync();
    if (result.ok) {
      // Tam sayfa navigasyonu — tüm client state (React Query cache dahil)
      // sıfırlanır; hedef zaten oturumsuz olduğundan middleware `/giris`e
      // yönlendirecektir, ama doğrudan oraya gitmek round-trip'i atlar.
      window.location.href = "/giris";
      return;
    }
    setError(result.error);
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl bg-card p-5 ring-1 ring-destructive/40 sm:p-6">
      <div>
        <h2 className="font-heading text-base font-semibold text-destructive">Tehlikeli Bölge</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          Hesabını kalıcı olarak sil. Bu işlem geri alınamaz.
        </p>
      </div>
      <div>
        <Button type="button" variant="destructive" onClick={() => setOpen(true)} className="min-h-11 sm:min-h-10">
          Hesabımı Sil
        </Button>
      </div>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hesabını kalıcı olarak sil</DialogTitle>
            <DialogDescription>
              Bu işlem <strong>geri alınamaz</strong>. Hesabınla birlikte çalışma programın,
              ilerleme kayıtların, yanlışların, tekrar geçmişin, denemelerin ve not/kart
              verilerin kalıcı olarak silinecek.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Label htmlFor="delete-confirm">
              Onaylamak için e-postanı yaz: <span className="font-medium text-foreground">{email}</span>
            </Label>
            <Input
              id="delete-confirm"
              type="text"
              autoComplete="off"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
            />
          </div>

          {error && (
            <p className="text-sm font-medium text-destructive" role="alert">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} className="min-h-10">
              Vazgeç
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!confirmed || mutation.isPending}
              onClick={handleDelete}
              className="min-h-10"
            >
              {mutation.isPending ? "Siliniyor…" : "Kalıcı Olarak Sil"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
