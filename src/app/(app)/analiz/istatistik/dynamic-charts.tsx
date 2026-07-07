"use client";

import dynamic from "next/dynamic";

/**
 * Bölüm 23.2 — "Recharts yalnızca analiz rotalarında dynamic import."
 * `next/dynamic`'in `ssr: false` seçeneği yalnızca bir Client Component
 * içinden çağrılabilir (Next.js 15 App Router kısıtı); bu yüzden asıl grafik
 * bileşenleri (`charts.tsx`) buradan, ayrı bir "use client" dosyasından
 * dinamik olarak sarmalanır. `page.tsx` (RSC) yalnızca buradan import eder.
 */
export const ExamNetTrendChart = dynamic(() => import("./charts").then((m) => m.ExamNetTrendChart), {
  ssr: false,
});
export const DailyVolumeChart = dynamic(() => import("./charts").then((m) => m.DailyVolumeChart), {
  ssr: false,
});
export const AccuracyComparisonChart = dynamic(
  () => import("./charts").then((m) => m.AccuracyComparisonChart),
  { ssr: false },
);
export const StudyHeatmap = dynamic(() => import("./charts").then((m) => m.StudyHeatmap), { ssr: false });
export const MistakeReasonPieChart = dynamic(
  () => import("./charts").then((m) => m.MistakeReasonPieChart),
  { ssr: false },
);
export const WeightComplianceChart = dynamic(
  () => import("./charts").then((m) => m.WeightComplianceChart),
  { ssr: false },
);
