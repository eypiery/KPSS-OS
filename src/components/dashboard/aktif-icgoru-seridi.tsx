"use client";

import { useState, useTransition } from "react";
import { X } from "lucide-react";
import { markInsightRead } from "@/actions/insights";
import { Button } from "@/components/ui/button";
import type { ActiveInsight } from "@/app/(app)/dashboard-data";

/**
 * Bölüm 6.1/15.1 — Aktif İçgörü şeridi: "varsa, amber zemin, kapatılabilir...
 * kapatılana veya çözülene kadar görünür." Kapatma = `markInsightRead`
 * (aktif→okundu, Bölüm 22 yaşam döngüsü). Bölüm 23.3'teki kural burada da
 * geçerlidir: "hata → optimistic geri alınır" — bu yüzden yerel state
 * yalnızca sunucu eylemi `{ ok: true }` döndürünce güncellenir (bkz.
 * `quick-log-form.tsx`teki `handleUndo` deseni); aksi hâlde şerit görünür
 * kalır ve hata mesajı gösterilir.
 */
export function AktifIcgoruSeridi({ insight }: { insight: ActiveInsight }) {
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (dismissed) return null;

  return (
    <div className="flex items-start justify-between gap-3 border-l-2 border-warning bg-[color-mix(in_srgb,var(--warning)_8%,var(--app-surface))] px-4 py-3 text-sm shadow-[var(--app-shadow)]">
      <div>
        <p className="font-medium">{insight.title}</p>
        <p className="text-muted-foreground">{insight.body}</p>
        {error && <p className="mt-1 text-destructive">{error}</p>}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="İçgörüyü kapat"
        disabled={isPending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await markInsightRead({ id: insight.id });
            if (result.ok) {
              setDismissed(true);
            } else {
              setError(result.error);
            }
          });
        }}
      >
        <X className="size-4" />
      </Button>
    </div>
  );
}
