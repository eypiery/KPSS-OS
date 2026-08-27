export type SectionTheme =
  | "dashboard"
  | "koc"
  | "daily"
  | "program"
  | "review"
  | "mistakes"
  | "exams"
  | "notes"
  | "analysis"
  | "social"
  | "play"
  | "settings";

const SECTION_ROUTES: readonly [prefix: string, theme: SectionTheme][] = [
  ["/oyun", "play"],
  ["/koc", "koc"],
  ["/sosyal", "social"],
  ["/analiz", "analysis"],
  ["/denemeler", "exams"],
  ["/yanlislar", "mistakes"],
  ["/tekrarlar", "review"],
  ["/program", "program"],
  ["/gunluk", "daily"],
  ["/notlar", "notes"],
  ["/ayarlar", "settings"],
];

export const SECTION_LABELS: Record<SectionTheme, string> = {
  dashboard: "Home",
  koc: "AI Koç",
  daily: "Günlük çalışma",
  program: "Program",
  review: "Tekrarlar",
  mistakes: "Yanlış defteri",
  exams: "Denemeler",
  notes: "Çalışma notları",
  analysis: "İçgörü",
  social: "Sosyal",
  play: "Oyun",
  settings: "Ayarlar",
};

export function getSectionTheme(pathname: string): SectionTheme {
  const cleanPathname = pathname.split("?", 1)[0];
  return SECTION_ROUTES.find(([prefix]) => cleanPathname === prefix || cleanPathname.startsWith(`${prefix}/`))?.[1]
    ?? "dashboard";
}
