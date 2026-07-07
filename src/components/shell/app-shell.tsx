"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Menu, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useUiStore } from "@/stores/ui-store";
import { signOut } from "@/app/(auth)/giris/actions";
import type { ActiveInsight } from "@/app/(app)/dashboard-data";
import { ANALIZ_ITEMS, NAV_ITEMS, SETTINGS_ITEM, type NavItem } from "./nav-items";

type AppShellProps = {
  examDaysLeft: number | null;
  activeInsight: ActiveInsight | null;
  children: React.ReactNode;
};

/** Bölüm 22 — şiddete göre rozet rengi (kritik=rose, uyari=amber, bilgi=varsayılan). */
const INSIGHT_BADGE_CLASS: Record<ActiveInsight["severity"], string> = {
  kritik: "border-destructive/40 bg-destructive/10 text-destructive",
  uyari: "border-warning/40 bg-warning/10 text-warning",
  bilgi: "text-muted-foreground",
};

function NavLink({ item, collapsed }: { item: NavItem; collapsed?: boolean }) {
  const pathname = usePathname();
  const isActive = pathname === item.href;
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
        isActive
          ? "bg-accent text-accent-foreground"
          : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
      )}
    >
      <Icon className="size-4 shrink-0" />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Link>
  );
}

/** 375 px'te 5 öğenin sığması için ikon + kısa etiket, dikey ve kompakt (Bölüm 14.1). */
function MobileNavLink({ item }: { item: NavItem }) {
  const pathname = usePathname();
  const isActive = pathname === item.href;
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-medium",
        isActive ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <Icon className="size-4 shrink-0" />
      <span className="w-full truncate text-center">{item.mobileLabel ?? item.label}</span>
    </Link>
  );
}

function TopBar({
  examDaysLeft,
  activeInsight,
}: {
  examDaysLeft: number | null;
  activeInsight: ActiveInsight | null;
}) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
      <div className="flex items-center gap-3 text-sm">
        <span className="font-medium tabular-nums">
          {examDaysLeft !== null ? `Sınava ${examDaysLeft} gün` : "Sınava — gün"}
        </span>
        <span className="text-muted-foreground">·</span>
        {/* Faz etiketi: program_days S1'de seed edilir; o zamana kadar nötr. */}
        <span className="text-muted-foreground">Faz: —</span>
      </div>
      <div className="flex items-center gap-3">
        {/* Disiplin mini-halkası placeholder — gerçek veri S2'de (daily_metrics). */}
        <div
          aria-label="Disiplin skoru — henüz hesaplanmadı"
          className="flex size-7 items-center justify-center rounded-full border border-border text-[11px] text-muted-foreground"
        >
          —
        </div>
        {/* Bölüm 14.2/22 — en yüksek şiddetli aktif içgörü (S4-A). */}
        <Badge
          variant="outline"
          className={cn("max-w-48 truncate", activeInsight && INSIGHT_BADGE_CLASS[activeInsight.severity])}
          title={activeInsight?.title}
        >
          {activeInsight ? activeInsight.title : "İçgörü yok"}
        </Badge>
        <form action={signOut}>
          <Button type="submit" variant="ghost" size="sm">
            Çıkış
          </Button>
        </form>
      </div>
    </header>
  );
}

function DesktopSidebar() {
  const { isSidebarCollapsed, toggleSidebar } = useUiStore();
  const [isAnalizOpen, setIsAnalizOpen] = useState(true);

  return (
    <aside
      className={cn(
        "hidden shrink-0 flex-col border-r border-border p-3 transition-[width] md:flex",
        isSidebarCollapsed ? "w-16" : "w-56",
      )}
    >
      <nav className="flex flex-1 flex-col gap-1">
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.href} item={item} collapsed={isSidebarCollapsed} />
        ))}

        <button
          type="button"
          onClick={() => setIsAnalizOpen((open) => !open)}
          className="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          <span className={cn(!isSidebarCollapsed && "truncate")}>
            {isSidebarCollapsed ? "..." : "Analiz"}
          </span>
          {!isSidebarCollapsed && (
            <ChevronDown className={cn("size-3.5 transition-transform", isAnalizOpen && "rotate-180")} />
          )}
        </button>
        {isAnalizOpen && (
          <div className={cn("flex flex-col gap-1", !isSidebarCollapsed && "pl-3")}>
            {ANALIZ_ITEMS.map((item) => (
              <NavLink key={item.href} item={item} collapsed={isSidebarCollapsed} />
            ))}
          </div>
        )}

        <div className="mt-auto">
          <NavLink item={SETTINGS_ITEM} collapsed={isSidebarCollapsed} />
        </div>
      </nav>

      <button
        type="button"
        onClick={toggleSidebar}
        className="mt-2 self-start rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent"
      >
        {isSidebarCollapsed ? "»" : "« Daralt"}
      </button>
    </aside>
  );
}

/**
 * Bölüm 14.2 — Global FAB menüsü: Soru Girişi / Yanlış Ekle / Deneme Ekle.
 * Üçü de aktif (S1/S2-B/S3). "Yanlış Ekle" `?ekle=1` ile `/yanlislar`'a
 * gider — sayfa bu parametreyi okuyup ekleme dialog'unu otomatik açar.
 * "Deneme Ekle" doğrudan tek-sayfa ekleme formuna gider (Bölüm 17: FAB'dan
 * her yerden 2 tık).
 */
function FabMenuContent() {
  return (
    <div className="flex w-48 flex-col gap-1">
      <Link
        href="/gunluk"
        className="rounded-md px-2.5 py-2 text-sm font-medium hover:bg-accent hover:text-accent-foreground"
      >
        Soru Girişi
      </Link>
      <Link
        href="/yanlislar?ekle=1"
        className="rounded-md px-2.5 py-2 text-sm font-medium hover:bg-accent hover:text-accent-foreground"
      >
        Yanlış Ekle
      </Link>
      <Link
        href="/denemeler/yeni"
        className="rounded-md px-2.5 py-2 text-sm font-medium hover:bg-accent hover:text-accent-foreground"
      >
        Deneme Ekle
      </Link>
    </div>
  );
}

function DesktopFab() {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="icon-lg"
            className="fixed right-6 bottom-6 hidden rounded-full shadow-lg md:flex"
            aria-label="Hızlı giriş"
          >
            <Plus className="size-5" />
          </Button>
        }
      />
      <PopoverContent align="end" side="top">
        <FabMenuContent />
      </PopoverContent>
    </Popover>
  );
}

function MobileTabBar() {
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  // Bölüm 14.1 mobil düzeni: Dashboard, Günlük, (+) merkez FAB, Tekrarlar, Daha Fazla.
  const mobileItems = [NAV_ITEMS[0], NAV_ITEMS[1]];
  const tekrarlar = NAV_ITEMS[3];
  const moreItems = [NAV_ITEMS[2], NAV_ITEMS[4], NAV_ITEMS[5], ...ANALIZ_ITEMS, SETTINGS_ITEM];

  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 flex h-16 items-stretch border-t border-border bg-background md:hidden">
      {mobileItems.map((item) => (
        <MobileNavLink key={item.href} item={item} />
      ))}

      <div className="flex flex-1 items-center justify-center">
        <Popover>
          <PopoverTrigger
            render={
              <Button type="button" size="icon-lg" className="rounded-full shadow-lg" aria-label="Hızlı giriş">
                <Plus className="size-5" />
              </Button>
            }
          />
          <PopoverContent align="center" side="top">
            <FabMenuContent />
          </PopoverContent>
        </Popover>
      </div>

      <MobileNavLink item={tekrarlar} />

      <Sheet open={isMoreOpen} onOpenChange={setIsMoreOpen}>
        <SheetTrigger className="flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-medium text-muted-foreground">
          <Menu className="size-4 shrink-0" />
          <span className="w-full truncate text-center">Daha Fazla</span>
        </SheetTrigger>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>Daha Fazla</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-1 p-4 pt-0">
            {moreItems.map((item) => (
              <NavLink key={item.href} item={item} />
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </nav>
  );
}

export function AppShell({ examDaysLeft, activeInsight, children }: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-col">
      <TopBar examDaysLeft={examDaysLeft} activeInsight={activeInsight} />
      <div className="flex flex-1">
        <DesktopSidebar />
        <main className="flex-1 pb-16 md:pb-0">{children}</main>
      </div>
      <DesktopFab />
      <MobileTabBar />
    </div>
  );
}
