"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { KonuListItem } from "./data";

type MasteryFilter = "" | "zayif" | "gelisiyor" | "guclu";

function masteryBand(score: number): Exclude<MasteryFilter, ""> {
  if (score < 40) return "zayif";
  if (score <= 70) return "gelisiyor";
  return "guclu";
}

const MASTERY_LABELS: Record<Exclude<MasteryFilter, "">, string> = {
  zayif: "Zayıf",
  gelisiyor: "Gelişiyor",
  guclu: "Güçlü",
};

const MASTERY_TONE: Record<Exclude<MasteryFilter, "">, string> = {
  zayif: "border-[var(--danger)]/35 bg-[var(--danger)]/10 text-[var(--danger)]",
  gelisiyor: "border-[var(--warning)]/35 bg-[var(--warning)]/10 text-[var(--warning)]",
  guclu: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
};

/** Bölüm 6.5 — Konular listesi: filtreler client-side (Yanlış Defteri deseniyle aynı). */
export function KonularClient({ initialItems }: { initialItems: KonuListItem[] }) {
  const [masteryFilter, setMasteryFilter] = useState<MasteryFilter>("");
  const [staleOnly, setStaleOnly] = useState(false);
  const [openWrongOnly, setOpenWrongOnly] = useState(false);

  const bandCounts = useMemo(() => {
    const counts = { zayif: 0, gelisiyor: 0, guclu: 0 };
    for (const item of initialItems) {
      counts[masteryBand(item.masteryScore)] += 1;
    }
    return counts;
  }, [initialItems]);

  const filtered = useMemo(() => {
    return initialItems.filter((item) => {
      if (masteryFilter && masteryBand(item.masteryScore) !== masteryFilter) return false;
      if (openWrongOnly && item.openWrongCount === 0) return false;
      if (staleOnly) {
        if (!item.lastStudiedDate) return false;
        const daysSince = Math.floor(
          (Date.now() - new Date(item.lastStudiedDate).getTime()) / (1000 * 60 * 60 * 24),
        );
        if (daysSince <= 14) return false;
      }
      return true;
    });
  }, [initialItems, masteryFilter, staleOnly, openWrongOnly]);

  const hasActiveFilter = masteryFilter !== "" || staleOnly || openWrongOnly;

  function resetFilters() {
    setMasteryFilter("");
    setStaleOnly(false);
    setOpenWrongOnly(false);
  }

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Hakimiyet özeti" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] px-4 py-3">
          <span className="block text-xs font-medium text-muted-foreground">Toplam konu</span>
          <strong className="mt-1 block text-2xl font-semibold text-foreground tabular-nums">
            {initialItems.length}
          </strong>
        </div>
        <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] px-4 py-3">
          <span className="block text-xs font-medium text-[var(--danger)]">Zayıf (&lt;40)</span>
          <strong className="mt-1 block text-2xl font-semibold text-foreground tabular-nums">
            {bandCounts.zayif}
          </strong>
        </div>
        <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] px-4 py-3">
          <span className="block text-xs font-medium text-[var(--warning)]">Gelişiyor (40–70)</span>
          <strong className="mt-1 block text-2xl font-semibold text-foreground tabular-nums">
            {bandCounts.gelisiyor}
          </strong>
        </div>
        <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] px-4 py-3">
          <span className="block text-xs font-medium text-[var(--success)]">Güçlü (&gt;70)</span>
          <strong className="mt-1 block text-2xl font-semibold text-foreground tabular-nums">
            {bandCounts.guclu}
          </strong>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-3">
        <select
          aria-label="Hakimiyet seviyesi filtresi"
          value={masteryFilter}
          onChange={(e) => setMasteryFilter(e.target.value as MasteryFilter)}
          className="select-native min-h-11 w-full sm:min-h-9 sm:w-auto"
        >
          <option value="">Tüm hakimiyet seviyeleri</option>
          {(Object.keys(MASTERY_LABELS) as Exclude<MasteryFilter, "">[]).map((k) => (
            <option key={k} value={k}>
              {MASTERY_LABELS[k]}
            </option>
          ))}
        </select>

        <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] px-3 py-2 text-sm text-foreground sm:min-h-9">
          <input
            type="checkbox"
            checked={staleOnly}
            onChange={(e) => setStaleOnly(e.target.checked)}
            className="size-6 accent-primary"
          />
          <span>{">"}14 gün dokunulmamış</span>
        </label>

        <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] px-3 py-2 text-sm text-foreground sm:min-h-9">
          <input
            type="checkbox"
            checked={openWrongOnly}
            onChange={(e) => setOpenWrongOnly(e.target.checked)}
            className="size-6 accent-primary"
          />
          <span>Açık yanlışı olanlar</span>
        </label>

        {hasActiveFilter && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={resetFilters}
            className="min-h-11 sm:ml-auto sm:min-h-9"
          >
            Filtreleri temizle
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="border-l-2 border-[var(--section-accent)] bg-[var(--app-surface)] px-5 py-6">
          <p className="font-medium text-foreground">Seçilen kriterlere uyan konu bulunamadı.</p>
          {hasActiveFilter && (
            <Button
              type="button"
              variant="outline"
              size="default"
              onClick={resetFilters}
              className="mt-4 min-h-11"
            >
              Filtreleri sıfırla
            </Button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)]">
          <div className="hidden grid-cols-[minmax(0,1fr)_auto_5.5rem_5.5rem_2rem] items-center gap-4 border-b border-[var(--app-soft-line)] bg-[var(--app-surface-strong)] px-4 py-2.5 text-xs font-semibold text-muted-foreground sm:grid">
            <span>Ders ve konu</span>
            <span>Hakimiyet</span>
            <span className="text-right">Doğruluk</span>
            <span className="text-right">Açık yanlış</span>
            <span className="sr-only">Detay</span>
          </div>
          <ul className="divide-y divide-[var(--app-soft-line)]">
            {filtered.map((item) => {
              const band = masteryBand(item.masteryScore);
              return (
                <li key={item.id}>
                  <Link
                    href={`/analiz/konular/${item.id}`}
                    className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 outline-none transition-colors duration-150 hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring sm:grid-cols-[minmax(0,1fr)_auto_5.5rem_5.5rem_2rem] sm:gap-4"
                  >
                    <div className="min-w-0">
                      <span className="block text-xs font-medium text-muted-foreground">
                        {item.subjectName}
                      </span>
                      <span className="mt-0.5 block break-words text-sm font-medium text-foreground">
                        {item.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 justify-self-end">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${MASTERY_TONE[band]}`}
                      >
                        <span>{MASTERY_LABELS[band]}</span>
                        <span>{item.masteryScore}</span>
                      </span>
                    </div>

                    <span className="hidden text-right text-xs font-medium text-muted-foreground tabular-nums sm:block">
                      {item.accuracyPct !== null ? `%${item.accuracyPct.toFixed(0)}` : "—"}
                    </span>

                    <span
                      className={`hidden text-right text-xs font-medium tabular-nums sm:block ${
                        item.openWrongCount > 0 ? "text-[var(--danger)]" : "text-muted-foreground"
                      }`}
                    >
                      {item.openWrongCount > 0 ? `${item.openWrongCount} yanlış` : "—"}
                    </span>

                    <ChevronRight
                      className="hidden size-4 justify-self-end text-muted-foreground sm:block"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
