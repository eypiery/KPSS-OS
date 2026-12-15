"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, Info, OctagonAlert, X } from "lucide-react";
import { markInsightRead } from "@/actions/insights";
import { Button } from "@/components/ui/button";
import type { ActiveInsight } from "@/app/(app)/dashboard-data";

const SEVERITY_META: Record<
  ActiveInsight["severity"],
  {
    label: string;
    borderClass: string;
    surfaceClass: string;
    badgeClass: string;
    Icon: typeof AlertTriangle;
  }
> = {
  kritik: {
    label: "Kritik uyarı",
    borderClass: "border-l-danger",
    surfaceClass: "bg-[color-mix(in_srgb,var(--danger)_8%,var(--app-surface))]",
    badgeClass: "text-danger",
    Icon: OctagonAlert,
  },
  uyari: {
    label: "Dikkat",
    borderClass: "border-l-warning",
    surfaceClass: "bg-[color-mix(in_srgb,var(--warning)_8%,var(--app-surface))]",
    badgeClass: "text-warning",
    Icon: AlertTriangle,
  },
  bilgi: {
    label: "Bilgi notu",
    borderClass: "border-l-info",
    surfaceClass: "bg-[color-mix(in_srgb,var(--info)_8%,var(--app-surface))]",
    badgeClass: "text-info",
    Icon: Info,
  },
};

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

  const meta = SEVERITY_META[insight.severity];
  const Icon = meta.Icon;

  return (
    <aside
      aria-label="Aktif çalışma içgörüsü"
      className={`flex items-start justify-between gap-3 rounded-xl border border-[var(--app-line)] border-l-4 ${meta.borderClass} ${meta.surfaceClass} px-4 py-3.5 text-sm shadow-[var(--app-shadow)]`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className={`mt-0.5 shrink-0 ${meta.badgeClass}`} aria-hidden="true">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <p className={`text-xs font-semibold ${meta.badgeClass}`}>{meta.label}</p>
          <p className="mt-0.5 font-heading font-semibold text-foreground">{insight.title}</p>
          <p className="mt-1 leading-relaxed text-muted-foreground">{insight.body}</p>
          {error ? (
            <p role="alert" className="mt-1.5 text-xs font-medium text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 shrink-0 sm:size-9"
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
        <X className="size-4" aria-hidden="true" />
      </Button>
    </aside>
  );
}
