import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  BookOpenCheck,
  BookX,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardList,
  Home,
  NotebookText,
  RotateCcw,
  Settings,
  Sparkles,
  UsersRound,
  Trophy,
} from "lucide-react";

export type ProductModuleKey = "home" | "study" | "insights" | "community" | "play" | "identity";
export type ProductModuleStatus = "active" | "future";

export type ProductModule = {
  label: string;
  status: ProductModuleStatus;
  accent: "neutral" | "study" | "review" | "insights" | "community" | "play" | "identity";
  icon: LucideIcon;
};

export type NavItem = {
  label: string;
  mobileLabel?: string;
  href: string;
  icon: LucideIcon;
  module: ProductModuleKey;
  primaryMobile?: boolean;
};

export type NavGroup = {
  label: string;
  module: ProductModuleKey;
  items: NavItem[];
};

export const PRODUCT_MODULES: Record<ProductModuleKey, ProductModule> = {
  home: { label: "Home", status: "active", accent: "neutral", icon: Home },
  study: { label: "Çalışma", status: "active", accent: "study", icon: BookOpenCheck },
  insights: { label: "İçgörü", status: "active", accent: "insights", icon: ChartNoAxesCombined },
  community: { label: "Sosyal", status: "active", accent: "community", icon: UsersRound },
  play: { label: "Oyun", status: "active", accent: "play", icon: Trophy },
  identity: { label: "Kimlik", status: "future", accent: "identity", icon: Settings },
};

const HOME_ITEM: NavItem = {
  label: "Home",
  mobileLabel: "Home",
  href: "/",
  icon: Home,
  module: "home",
  primaryMobile: true,
};

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Ana Alan",
    module: "home",
    items: [HOME_ITEM],
  },
  {
    label: "Çalışma",
    module: "study",
    items: [
      { label: "AI Koç", mobileLabel: "Koç", href: "/koc", icon: Sparkles, module: "study" },
      { label: "Günlük Çalışma", mobileLabel: "Günlük", href: "/gunluk", icon: BookOpenCheck, module: "study", primaryMobile: true },
      { label: "Program", href: "/program", icon: CalendarDays, module: "study" },
      { label: "Tekrarlar", href: "/tekrarlar", icon: RotateCcw, module: "study", primaryMobile: true },
      { label: "Yanlış Defteri", href: "/yanlislar", icon: BookX, module: "study" },
      { label: "Denemeler", href: "/denemeler", icon: ClipboardList, module: "study" },
      { label: "Çalışma Notlarım", mobileLabel: "Notlar", href: "/notlar", icon: NotebookText, module: "study", primaryMobile: true },
    ],
  },
  {
    label: "İçgörü",
    module: "insights",
    items: [
      { label: "Dersler", href: "/analiz/dersler", icon: BarChart3, module: "insights" },
      { label: "Konular", href: "/analiz/konular", icon: BarChart3, module: "insights" },
      { label: "İstatistik", href: "/analiz/istatistik", icon: ChartNoAxesCombined, module: "insights" },
      { label: "Raporlar", href: "/analiz/rapor", icon: ClipboardList, module: "insights" },
    ],
  },
  {
    label: "Sosyal",
    module: "community",
    items: [
      { label: "Sosyal", href: "/sosyal", icon: UsersRound, module: "community" },
    ],
  },
  {
    label: "Oyun",
    module: "play",
    items: [
      { label: "Oyun Merkezi", mobileLabel: "Oyun", href: "/oyun", icon: Trophy, module: "play" },
    ],
  },
];

export const SETTINGS_ITEM: NavItem = { label: "Ayarlar", href: "/ayarlar", icon: Settings, module: "identity" };

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);
export const ANALIZ_ITEMS: NavItem[] = NAV_GROUPS.find((group) => group.module === "insights")?.items ?? [];

export function getRenderableNavigationGroups(): NavGroup[] {
  return NAV_GROUPS.filter((group) => PRODUCT_MODULES[group.module].status === "active");
}

export function getMobilePrimaryItems(): NavItem[] {
  const mobileOrder = ["/", "/gunluk", "/notlar", "/tekrarlar"];
  const primaryItems = NAV_ITEMS.filter((item) => item.primaryMobile);

  return mobileOrder
    .map((href) => primaryItems.find((item) => item.href === href))
    .filter((item): item is NavItem => Boolean(item));
}

export function getOverflowNavigationItems(): NavItem[] {
  const primaryHrefs = new Set(getMobilePrimaryItems().map((item) => item.href));
  return [...NAV_ITEMS.filter((item) => !primaryHrefs.has(item.href)), SETTINGS_ITEM];
}
