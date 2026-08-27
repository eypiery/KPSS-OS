"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ExitDialogProps = {
  open: boolean;
  answered: number;
  total: number;
  onCancel: () => void;
  onConfirm: () => void;
};

/**
 * Çıkış onayı — hafif, tek cümlelik, tuzaksız.
 *
 * Yalnızca gerçekten kaybedilecek bir ilerleme varken açılır (durum
 * makinesi bunu garanti eder: `EXIT_REQUEST` yalnızca aktif turda geçerli).
 * Kaçış yolları açık bırakılır: Esc, dış tıklama ve "Devam et" aynı sonucu
 * verir.
 */
export function ExitDialog({ open, answered, total, onCancel, onConfirm }: ExitDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onCancel())}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Bu turdan çıkmak istediğine emin misin?</DialogTitle>
          <DialogDescription>
            {answered} / {total} soru cevaplandı. Çıkarsan bu turun puanı kaydedilmez.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={onCancel} autoFocus className="min-h-10 px-4">
            Devam et
          </Button>
          <Button variant="destructive" onClick={onConfirm} className="min-h-10 px-4">
            Turdan çık
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
