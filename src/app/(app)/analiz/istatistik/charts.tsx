"use client";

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
 * Bölüm 3.1 — ders renk anahtarları (blue/violet/amber/emerald/rose/cyan),
 * Recharts SVG props'ları (`stroke`/`fill`) için gerçek hex değerlerine
 * çevrilir. Tailwind'in standart `-500` paleti; `amber`/`emerald`/`rose`
 * değerleri zaten `globals.css`teki `--warning`/`--success`/`--destructive`
 * ile birebir aynıdır (Bölüm 13.1 renk sistemiyle tutarlılık).
 */
const SUBJECT_COLOR_HEX: Record<string, string> = {
  blue: "#3b82f6",
  violet: "#8b5cf6",
  amber: "#f59e0b",
  emerald: "#10b981",
  rose: "#f43f5e",
  cyan: "#06b6d4",
};

function colorFor(colorKey: string): string {
  return SUBJECT_COLOR_HEX[colorKey] ?? "#a1a1aa";
}

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 };
const GRID_STROKE = "var(--border)";

/** 1) Deneme net trendi (ders filtreli, multi-series LineChart). */
export function ExamNetTrendChart({
  data,
  subjects,
}: {
  data: ExamNetTrendPoint[];
  subjects: SubjectMeta[];
}) {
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
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={rows}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
        <XAxis dataKey="date" tick={AXIS_TICK} />
        <YAxis tick={AXIS_TICK} />
        <Tooltip />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {subjects.map((s) => (
          <Line
            key={s.id}
            type="monotone"
            dataKey={s.id}
            name={s.name}
            stroke={colorFor(s.color)}
            connectNulls
            dot={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** 2) Günlük soru hacmi (AreaChart, stacked, ders bazında). */
export function DailyVolumeChart({ data, subjects }: { data: DailyVolumeRow[]; subjects: SubjectMeta[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
        <XAxis dataKey="date" tick={AXIS_TICK} />
        <YAxis tick={AXIS_TICK} />
        <Tooltip />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {subjects.map((s) => (
          <Area
            key={s.id}
            type="monotone"
            dataKey={s.id}
            name={s.name}
            stackId="volume"
            stroke={colorFor(s.color)}
            fill={colorFor(s.color)}
            fillOpacity={0.6}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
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
  const nameById = new Map(subjects.map((s) => [s.id, s.name]));
  const rows = data.map((d) => ({
    name: nameById.get(d.subjectId) ?? "Ders",
    "Önceki 14 gün": d.previous14Pct !== null ? Math.round(d.previous14Pct) : null,
    "Son 14 gün": d.last14Pct !== null ? Math.round(d.last14Pct) : null,
  }));

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={rows}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
        <XAxis dataKey="name" tick={AXIS_TICK} />
        <YAxis tick={AXIS_TICK} unit="%" />
        <Tooltip />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Bar dataKey="Önceki 14 gün" fill="var(--muted-foreground)" />
        <Bar dataKey="Son 14 gün" fill="var(--primary)" />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** 4) Çalışma ısı takvimi — CSS grid tabanlı heatmap (JS animasyon kütüphanesi yok, Bölüm 16/RT2-19). */
export function StudyHeatmap({ data }: { data: HeatmapDay[] }) {
  const max = Math.max(1, ...data.map((d) => d.questionCount));

  function intensity(count: number): string {
    if (count === 0) return "bg-muted";
    const ratio = count / max;
    if (ratio > 0.75) return "bg-primary";
    if (ratio > 0.5) return "bg-primary/70";
    if (ratio > 0.25) return "bg-primary/40";
    return "bg-primary/20";
  }

  return (
    <div className="flex flex-wrap gap-1">
      {data.map((d) => (
        <div
          key={d.date}
          title={`${d.date}: ${d.questionCount} soru`}
          className={`size-3.5 rounded-sm ${intensity(d.questionCount)}`}
        />
      ))}
    </div>
  );
}

/** 5) Hata nedeni dağılımı (PieChart). */
export function MistakeReasonPieChart({ data }: { data: MistakeReasonSlice[] }) {
  const colors = ["#3b82f6", "#8b5cf6", "#f59e0b", "#10b981", "#f43f5e", "#06b6d4"];
  const rows = data.map((d) => ({ name: d.reason, value: d.count }));

  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie data={rows} dataKey="value" nameKey="name" outerRadius={80} label>
          {rows.map((row, index) => (
            <Cell key={row.name} fill={colors[index % colors.length]} />
          ))}
        </Pie>
        <Tooltip />
        <Legend wrapperStyle={{ fontSize: 11 }} />
      </PieChart>
    </ResponsiveContainer>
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
  const nameById = new Map(subjects.map((s) => [s.id, s.name]));
  const rows = data.map((d) => ({
    name: nameById.get(d.subjectId) ?? "Ders",
    "Plan hedefi": d.targetSharePct !== null ? Math.round(d.targetSharePct * 10) / 10 : null,
    "Çalışma payı": d.actualSharePct !== null ? Math.round(d.actualSharePct * 10) / 10 : null,
  }));

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={rows}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
        <XAxis dataKey="name" tick={AXIS_TICK} />
        <YAxis tick={AXIS_TICK} unit="%" />
        <Tooltip />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Bar dataKey="Plan hedefi" fill="var(--muted-foreground)" />
        <Bar dataKey="Çalışma payı" fill="var(--primary)" />
      </BarChart>
    </ResponsiveContainer>
  );
}
