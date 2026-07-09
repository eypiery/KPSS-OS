"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { KonuListItem } from "./data";

type MasteryFilter = "" | "zayif" | "gelisiyor" | "guclu";

function masteryBand(score: number): MasteryFilter {
  if (score < 40) return "zayif";
  if (score <= 70) return "gelisiyor";
  return "guclu";
}

const MASTERY_LABELS: Record<Exclude<MasteryFilter, "">, string> = {
  zayif: "Zayıf",
  gelisiyor: "Gelişiyor",
  guclu: "Güçlü",
};

/** Bölüm 6.5 — Konular listesi: filtreler client-side (Yanlış Defteri deseniyle aynı). */
export function KonularClient({ initialItems }: { initialItems: KonuListItem[] }) {
  const [masteryFilter, setMasteryFilter] = useState<MasteryFilter>("");
  const [staleOnly, setStaleOnly] = useState(false);
  const [openWrongOnly, setOpenWrongOnly] = useState(false);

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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <select
          value={masteryFilter}
          onChange={(e) => setMasteryFilter(e.target.value as MasteryFilter)}
          className="select-native"
        >
          <option value="">Tüm hakimiyet seviyeleri</option>
          {(Object.keys(MASTERY_LABELS) as Exclude<MasteryFilter, "">[]).map((k) => (
            <option key={k} value={k}>
              {MASTERY_LABELS[k]}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            checked={staleOnly}
            onChange={(e) => setStaleOnly(e.target.checked)}
            className="accent-primary"
          />
          {">"}14 gün dokunulmamış
        </label>

        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            checked={openWrongOnly}
            onChange={(e) => setOpenWrongOnly(e.target.checked)}
            className="accent-primary"
          />
          Açık yanlışı olanlar
        </label>
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground">Kayıt bulunamadı.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map((item) => (
            <Card key={item.id} size="sm">
              <CardContent className="flex items-center justify-between gap-3">
                <Link href={`/analiz/konular/${item.id}`} className="flex-1 truncate text-sm underline">
                  {item.subjectName} · {item.name}
                </Link>
                <Badge variant="outline">{item.masteryScore}</Badge>
                <span className="w-16 text-right text-xs text-muted-foreground tabular-nums">
                  {item.accuracyPct !== null ? `${item.accuracyPct.toFixed(0)}%` : "—"}
                </span>
                <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
                  {item.openWrongCount > 0 ? `${item.openWrongCount} yanlış` : ""}
                </span>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
