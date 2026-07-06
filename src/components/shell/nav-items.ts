import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  BookOpenCheck,
  BookX,
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  RotateCcw,
  Settings,
} from "lucide-react";

export type NavItem = {
  label: string;
  /** Mobil alt tab bar için kısa etiket (Bölüm 14.1: "Günlük" ≠ "Günlük Çalışma"). */
  mobileLabel?: string;
  href: string;
  icon: LucideIcon;
};

/**
 * Bölüm 14.1 — 13 modül 8 navigasyon öğesine sıkıştırıldı. Alt sayfalar
 * ilgili sprint'lerde inşa edilir (S1–S4); bu iskelet yalnızca yapıyı kurar.
 */
export const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Günlük Çalışma", mobileLabel: "Günlük", href: "/gunluk", icon: BookOpenCheck },
  { label: "Program", href: "/program", icon: CalendarDays },
  { label: "Tekrarlar", href: "/tekrarlar", icon: RotateCcw },
  { label: "Yanlış Defteri", href: "/yanlislar", icon: BookX },
  { label: "Denemeler", href: "/denemeler", icon: ClipboardList },
];

export const ANALIZ_ITEMS: NavItem[] = [
  { label: "Dersler", href: "/analiz/dersler", icon: BarChart3 },
  { label: "Konular", href: "/analiz/konular", icon: BarChart3 },
  { label: "İstatistik", href: "/analiz/istatistik", icon: BarChart3 },
  { label: "Raporlar", href: "/analiz/rapor", icon: BarChart3 },
];

export const SETTINGS_ITEM: NavItem = { label: "Ayarlar", href: "/ayarlar", icon: Settings };
