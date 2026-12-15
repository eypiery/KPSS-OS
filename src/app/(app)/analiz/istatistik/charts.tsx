"use client";

import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  DailyVolumeRow,
  ExamNetTrendPoint,
  HeatmapDay,
  MistakeReasonSlice,
  SubjectAccuracyComparison,
  SubjectMeta,
  WeightComplianceBar,
} from "./data";

/**
 * `tokens.md` §3 Recharts renk sözleşmesi — ham hex yok, tema-uyumlu
 * semantic `--chart-*` ve `--spectrum-*` değişkenleri kullanılır.
 */
const SUBJECT_COLOR_TOKENS: Record<string, string> = {
  blue: "var(--chart-1)",
  emerald: "var(--chart-2)",
  amber: "var(--chart-3)",
  rose: "var(--chart-4)",
  violet: "var(--chart-5)",
  cyan: "var(--spectrum-cyan)",
};

const PIE_SERIES_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--spectrum-cyan)",
];

function colorFor(colorKey: string): string {
  return SUBJECT_COLOR_TOKENS[colorKey] ?? "var(--muted-foreground)";
}

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 12 };
const GRID_STROKE = "var(--app-soft-line)";
const TOOLTIP_CONTENT_STYLE = {
  backgroundColor: "var(--popover)",
  borderColor: "var(--app-line)",
  borderRadius: "var(--radius-lg)",
  color: "var(--popover-foreground)",
  fontSize: "12px",
};
const TOOLTIP_ITEM_STYLE = { color: "var(--popover-foreground)" };
const TOOLTIP_LABEL_STYLE = { color: "var(--muted-foreground)", fontWeight: 600 };

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

function ChartEmptyState({ message }: { message: string }) {
  return (
    <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed border-[var(--app-line)] bg-[var(--app-surface-subtle)] px-4 text-center text-xs text-muted-foreground">
      {message}
    </div>
  );
}

/** 1) Deneme net trendi (ders filtreli, multi-series LineChart). */
export function ExamNetTrendChart({
  data,
  subjects,
}: {
  data: ExamNetTrendPoint[];
  subjects: SubjectMeta[];
}) {
  const reducedMotion = usePrefersReducedMotion();
  if (data.length === 0) {
    return <ChartEmptyState message="Henüz deneme sonucu kaydedilmedi." />;
  }

  const dateOrder = [...new Set(data.map((d) => d.date))].sort();
  const bySubject = new Map(subjects.map((s) => [s.id, data.filter((d) => d.subjectId === s.id)]));
  const rows = dateOrder.map((date) => {
    const row: Record<string, string | number> = { date };
    for (const s of subjects) {
      const point = bySubject.get(s.id)?.find((d) => d.date === date);
      if (point) row[s.id] = point.net;
    }
    return row;
  });

  return (
    <div className="h-[220px] w-full" role="img" aria-label="Deneme net trendi grafiği">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
          <XAxis dataKey="date" tick={AXIS_TICK} />
          <YAxis tick={AXIS_TICK} />
          <Tooltip
            contentStyle={TOOLTIP_CONTENT_STYLE}
            itemStyle={TOOLTIP_ITEM_STYLE}
            labelStyle={TOOLTIP_LABEL_STYLE}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {subjects.map((s) => (
            <Line
              key={s.id}
              type="monotone"
              dataKey={s.id}
              name={s.name}
              stroke={colorFor(s.color)}
              strokeWidth={2}
              connectNulls
              dot={false}
              isAnimationActive={!reducedMotion}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** 2) Günlük soru hacmi (AreaChart, stacked, ders bazında). */
export function DailyVolumeChart({ data, subjects }: { data: DailyVolumeRow[]; subjects: SubjectMeta[] }) {
  const reducedMotion = usePrefersReducedMotion();
  if (data.length === 0) {
    return <ChartEmptyState message="Henüz günlük soru verisi oluşmadı." />;
  }

  return (
    <div className="h-[220px] w-full" role="img" aria-label="Günlük soru hacmi grafiği">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
          <XAxis dataKey="date" tick={AXIS_TICK} />
          <YAxis tick={AXIS_TICK} />
          <Tooltip
            contentStyle={TOOLTIP_CONTENT_STYLE}
            itemStyle={TOOLTIP_ITEM_STYLE}
            labelStyle={TOOLTIP_LABEL_STYLE}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {subjects.map((s) => (
            <Area
              key={s.id}
              type="monotone"
              dataKey={s.id}
              name={s.name}
              stackId="volume"
              stroke={colorFor(s.color)}
              fill={colorFor(s.color)}
              fillOpacity={0.55}
              isAnimationActive={!reducedMotion}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** 3) Ders doğruluk karşılaştırma (son 14 vs önceki 14, grouped BarChart). */
export function AccuracyComparisonChart({
  data,
  subjects,
}: {
  data: SubjectAccuracyComparison[];
  subjects: SubjectMeta[];
}) {
  const reducedMotion = usePrefersReducedMotion();
  const hasAny = data.some((d) => d.last14Pct !== null || d.previous14Pct !== null);
  if (!hasAny) {
    return <ChartEmptyState message="Doğruluk karşılaştırması için henüz yeterli soru yok." />;
  }

  const nameById = new Map(subjects.map((s) => [s.id, s.name]));
  const rows = data.map((d) => ({
    name: nameById.get(d.subjectId) ?? "Ders",
    "Önceki 14 gün": d.previous14Pct !== null ? Math.round(d.previous14Pct) : null,
    "Son 14 gün": d.last14Pct !== null ? Math.round(d.last14Pct) : null,
  }));

  return (
    <div className="h-[220px] w-full" role="img" aria-label="Ders doğruluk karşılaştırma grafiği">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
          <XAxis dataKey="name" tick={AXIS_TICK} />
          <YAxis tick={AXIS_TICK} unit="%" />
          <Tooltip
            contentStyle={TOOLTIP_CONTENT_STYLE}
            itemStyle={TOOLTIP_ITEM_STYLE}
            labelStyle={TOOLTIP_LABEL_STYLE}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar
            dataKey="Önceki 14 gün"
            fill="var(--muted-foreground)"
            radius={[4, 4, 0, 0]}
            isAnimationActive={!reducedMotion}
          />
          <Bar
            dataKey="Son 14 gün"
            fill="var(--chart-5)"
            radius={[4, 4, 0, 0]}
            isAnimationActive={!reducedMotion}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** 4) Çalışma ısı takvimi — opak CSS grid tabanlı heatmap (D-FP-9 uyumlu). */
export function StudyHeatmap({ data }: { data: HeatmapDay[] }) {
  if (data.length === 0) {
    return <ChartEmptyState message="Henüz program günü bulunmuyor." />;
  }

  const max = Math.max(1, ...data.map((d) => d.questionCount));

  function cellBackground(count: number): string {
    if (count === 0) return "var(--app-surface-subtle)";
    const ratio = count / max;
    if (ratio > 0.75) return "var(--section-accent)";
    if (ratio > 0.5) return "color-mix(in srgb, var(--section-accent) 72%, var(--app-surface))";
    if (ratio > 0.25) return "color-mix(in srgb, var(--section-accent) 46%, var(--app-surface))";
    return "color-mix(in srgb, var(--section-accent) 24%, var(--app-surface))";
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        role="img"
        aria-label={`${data.length} günlük çalışma yoğunluğu ısı haritası`}
        className="flex flex-wrap gap-1.5"
      >
        {data.map((d) => (
          <div
            key={d.date}
            title={`${d.date}: ${d.questionCount} soru`}
            style={{ backgroundColor: cellBackground(d.questionCount) }}
            className="size-3.5 rounded-[3px] border border-[var(--app-soft-line)]"
          />
        ))}
      </div>
      <div className="flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground">
        <span>Az</span>
        {[0, 0.2, 0.45, 0.7, 1].map((step, i) => (
          <span
            key={i}
            aria-hidden="true"
            style={{ backgroundColor: step === 0 ? "var(--app-surface-subtle)" : cellBackground(step * max) }}
            className="inline-block size-3 rounded-[3px] border border-[var(--app-soft-line)]"
          />
        ))}
        <span>Çok</span>
      </div>
    </div>
  );
}

/** 5) Hata nedeni dağılımı (PieChart). */
export function MistakeReasonPieChart({ data }: { data: MistakeReasonSlice[] }) {
  const reducedMotion = usePrefersReducedMotion();
  if (data.length === 0) {
    return <ChartEmptyState message="Henüz hata nedeni kaydı yok." />;
  }

  const rows = data.map((d) => ({ name: d.reason, value: d.count }));

  return (
    <div className="h-[220px] w-full" role="img" aria-label="Hata nedeni dağılımı grafiği">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={rows}
            dataKey="value"
            nameKey="name"
            outerRadius={76}
            innerRadius={34}
            paddingAngle={2}
            isAnimationActive={!reducedMotion}
          >
            {rows.map((row, index) => (
              <Cell key={row.name} fill={PIE_SERIES_COLORS[index % PIE_SERIES_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={TOOLTIP_CONTENT_STYLE}
            itemStyle={TOOLTIP_ITEM_STYLE}
            labelStyle={TOOLTIP_LABEL_STYLE}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

/** 6) Ağırlık uyumu (plan-kümülatife karşı, Bar). */
export function WeightComplianceChart({
  data,
  subjects,
}: {
  data: WeightComplianceBar[];
  subjects: SubjectMeta[];
}) {
  const reducedMotion = usePrefersReducedMotion();
  const hasAny = data.some((d) => d.targetSharePct !== null || d.actualSharePct !== null);
  if (!hasAny) {
    return <ChartEmptyState message="Plan ağırlık uyumu verisi henüz oluşmadı." />;
  }

  const nameById = new Map(subjects.map((s) => [s.id, s.name]));
  const rows = data.map((d) => ({
    name: nameById.get(d.subjectId) ?? "Ders",
    "Plan hedefi": d.targetSharePct !== null ? Math.round(d.targetSharePct * 10) / 10 : null,
    "Çalışma payı": d.actualSharePct !== null ? Math.round(d.actualSharePct * 10) / 10 : null,
  }));

  return (
    <div className="h-[220px] w-full" role="img" aria-label="Ağırlık uyumu grafiği">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
          <XAxis dataKey="name" tick={AXIS_TICK} />
          <YAxis tick={AXIS_TICK} unit="%" />
          <Tooltip
            contentStyle={TOOLTIP_CONTENT_STYLE}
            itemStyle={TOOLTIP_ITEM_STYLE}
            labelStyle={TOOLTIP_LABEL_STYLE}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar
            dataKey="Plan hedefi"
            fill="var(--muted-foreground)"
            radius={[4, 4, 0, 0]}
            isAnimationActive={!reducedMotion}
          />
          <Bar
            dataKey="Çalışma payı"
            fill="var(--chart-3)"
            radius={[4, 4, 0, 0]}
            isAnimationActive={!reducedMotion}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
