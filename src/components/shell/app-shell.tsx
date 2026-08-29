"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  UserRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { CommandPalette, openCommandPalette } from "@/components/command-palette";
import { useUiStore } from "@/stores/ui-store";
import { signOut } from "@/app/(auth)/giris/actions";
import type { ActiveInsight, ProgramStartInfo } from "@/app/(app)/dashboard-data";
import { PHASE_LABELS } from "@/app/(app)/program/labels";
import type { ExamConfig } from "@/lib/exam-countdown";
import { ExamCountdown } from "./exam-countdown";
import { isImmersiveRoute } from "./immersive-routes";
import {
  getMobilePrimaryItems,
  getOverflowNavigationItems,
  getRenderableNavigationGroups,
  PRODUCT_MODULES,
  SETTINGS_ITEM,
  type NavGroup,
  type NavItem,
} from "./nav-items";
import { getSectionTheme, SECTION_LABELS, type SectionTheme } from "./section-theme";

type AppShellProps = {
  examConfig: ExamConfig | null;
  phase: string | null;
  disciplineScore: number | null;
  userEmail: string | null;
  activeInsight: ActiveInsight | null;
  programStartInfo: ProgramStartInfo;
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
  const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`));
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "group/nav relative flex min-h-10 items-center gap-3 overflow-hidden rounded-lg px-3 py-2 text-sm font-medium outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-ring/50",
        isActive
          ? "bg-[color-mix(in_srgb,var(--section-accent)_13%,var(--app-surface))] text-foreground shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--section-accent)_22%,transparent)]"
          : "text-muted-foreground hover:bg-[var(--app-hover)] hover:text-foreground",
      )}
    >
      <span
        className={cn(
          "absolute inset-y-2 left-0 w-0.5 origin-center rounded-full bg-[var(--section-accent)] transition-transform duration-300 ease-[var(--ease-premium)]",
          isActive ? "scale-y-100" : "scale-y-0 group-hover/nav:scale-y-50",
        )}
      />
      <Icon className={cn("size-4 shrink-0 transition-colors duration-200", isActive && "text-[var(--section-accent)]")} />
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
        "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-semibold transition-colors duration-200",
        isActive ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <span className={cn("absolute top-0 h-0.5 w-8 origin-center rounded-full bg-[var(--section-accent)] transition-transform", isActive ? "scale-x-100" : "scale-x-0")} />
      <Icon className={cn("size-[18px] shrink-0 transition-colors duration-150", isActive && "text-[var(--section-accent)]")} />
      <span className="w-full truncate text-center">{item.mobileLabel ?? item.label}</span>
    </Link>
  );
}

function TopBar({
  examConfig,
  phase,
  disciplineScore,
  userEmail,
  activeInsight,
  programStartInfo,
  section,
}: {
  examConfig: ExamConfig | null;
  phase: string | null;
  disciplineScore: number | null;
  userEmail: string | null;
  activeInsight: ActiveInsight | null;
  programStartInfo: ProgramStartInfo;
  section: SectionTheme;
}) {
  const phaseLabel = phase ? (PHASE_LABELS[phase] ?? phase) : "—";
  const userInitial = userEmail?.[0]?.toLocaleUpperCase("tr-TR") ?? "K";

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between border-b border-[var(--app-soft-line)] bg-[color-mix(in_srgb,var(--app-canvas)_88%,transparent)] px-4 backdrop-blur-xl md:px-6">
      <div className="flex min-w-0 items-center gap-4 text-sm">
        <div className="hidden items-center gap-2 md:flex">
          <span className="size-2 rounded-full bg-[var(--section-accent)]" aria-hidden="true" />
          <span className="font-semibold text-foreground">{SECTION_LABELS[section]}</span>
        </div>
        <span className="hidden h-5 w-px bg-[var(--app-line)] md:inline" />
        <ExamCountdown examConfig={examConfig} />
        <span className="hidden h-5 w-px bg-[var(--app-line)] lg:inline" />
        {!phase && programStartInfo ? (
          <span className="hidden truncate text-xs text-muted-foreground tabular-nums lg:inline">
            Program {programStartInfo.startsInDays} gün sonra başlıyor
          </span>
        ) : (
          <span className="hidden text-xs font-medium text-muted-foreground lg:inline">{phaseLabel}</span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={openCommandPalette}
          className="flex h-10 items-center gap-2 rounded-lg bg-[var(--app-surface)] px-3 text-xs text-muted-foreground shadow-sm outline-none ring-1 ring-[var(--app-soft-line)] transition-all hover:-translate-y-px hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <Search className="size-3.5" />
          <span className="hidden sm:inline">Ara</span>
          <kbd className="hidden rounded bg-[var(--app-surface-subtle)] px-1 py-0.5 font-sans text-[10px] sm:inline">
            ⌘K
          </kbd>
        </button>
        <div
          aria-label={disciplineScore !== null ? `Disiplin skoru ${disciplineScore}` : "Disiplin skoru — henüz hesaplanmadı"}
          className="hidden h-10 items-center gap-1.5 px-2 text-xs font-medium text-muted-foreground sm:flex"
        >
          <span className="size-1.5 rounded-full bg-[var(--spectrum-emerald)]" />
          Disiplin <strong className="text-xs text-foreground tabular-nums">{disciplineScore !== null ? disciplineScore : "—"}</strong>
        </div>
        {activeInsight ? (
          <Badge
            variant="outline"
            className={cn("hidden max-w-44 truncate border-transparent bg-transparent px-1 text-xs lg:inline-flex", INSIGHT_BADGE_CLASS[activeInsight.severity])}
            title={activeInsight.title}
          >
            {activeInsight.title}
          </Badge>
        ) : null}
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                className="flex size-10 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--section-accent)_16%,var(--app-surface))] text-xs font-bold text-[var(--section-accent)] outline-none ring-1 ring-[color-mix(in_srgb,var(--section-accent)_30%,transparent)] transition-all hover:scale-[1.03] focus-visible:ring-2 focus-visible:ring-ring/50"
                aria-label="Hesap menüsü"
              >
                {userInitial}
              </button>
            }
          />
          <PopoverContent align="end" className="w-64">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2 px-1 pb-2">
                <div className="flex size-8 items-center justify-center rounded-md bg-[var(--app-surface-selected)]">
                  <UserRound className="size-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium">KPSS-OS hesabı</div>
                  <div className="truncate text-xs text-muted-foreground">{userEmail ?? "Oturum açık"}</div>
                </div>
              </div>
              <Link
                href="/ayarlar"
                className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <Settings className="size-4 text-muted-foreground" aria-hidden="true" />
                Ayarlar
              </Link>
              <form action={signOut}>
                <button
                  type="submit"
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-danger outline-none transition-colors hover:bg-danger/10 focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <LogOut className="size-4" aria-hidden="true" />
                  Çıkış yap
                </button>
              </form>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </header>
  );
}

function DesktopSidebar() {
  const { isSidebarCollapsed, toggleSidebar } = useUiStore();
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ study: true, insights: true });
  const groups = getRenderableNavigationGroups();

  return (
    <aside
      className={cn(
        "relative z-20 hidden shrink-0 flex-col border-r border-[var(--app-soft-line)] bg-[color-mix(in_srgb,var(--sidebar)_92%,transparent)] px-3 py-4 backdrop-blur-xl transition-[width] duration-300 ease-[var(--ease-premium)] md:flex",
        isSidebarCollapsed ? "w-[72px]" : "w-[268px]",
      )}
    >
      <div className="mb-7 flex h-11 items-center gap-3 px-2">
        <div className="relative flex size-10 items-center justify-center rounded-lg bg-[var(--app-surface)] text-sm font-black text-foreground ring-1 ring-[var(--app-soft-line)]">
          K<span className="absolute -right-1 -bottom-1 size-2.5 rounded-full border-2 border-[var(--sidebar)] bg-[var(--section-accent)]" />
        </div>
        {!isSidebarCollapsed && (
          <div className="min-w-0">
            <div className="text-sm font-bold leading-none">KPSS-OS</div>
            <div className="mt-1.5 text-xs text-muted-foreground">Öğrenci alanı</div>
          </div>
        )}
      </div>

      <nav className="flex flex-1 flex-col gap-1.5" aria-label="Ana navigasyon">
        {groups.map((group: NavGroup) => {
          const moduleMeta = PRODUCT_MODULES[group.module];
          const ModuleIcon = moduleMeta.icon;
          const isOpen = openGroups[group.module] ?? true;
          const isSingle = group.items.length === 1;

          return (
            <div key={group.module} className="flex flex-col gap-1">
              {isSingle ? (
                group.items.map((item) => <NavLink key={item.href} item={item} collapsed={isSidebarCollapsed} />)
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setOpenGroups((current) => ({ ...current, [group.module]: !isOpen }))}
                    className="flex min-h-9 items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
                    aria-expanded={isOpen}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <ModuleIcon className="size-3.5 shrink-0" aria-hidden="true" />
                      {!isSidebarCollapsed && <span className="truncate">{group.label}</span>}
                    </span>
                    {!isSidebarCollapsed && <ChevronDown className={cn("size-3.5 transition-transform", isOpen && "rotate-180")} />}
                  </button>
                  {isOpen && (
                    <div className={cn("flex flex-col gap-1", !isSidebarCollapsed && "pl-3")}>
                      {group.items.map((item) => (
                        <NavLink key={item.href} item={item} collapsed={isSidebarCollapsed} />
                      ))}
                    </div>
                  )}
                </>
              )}
              {group.module === "home" ? <div className="my-2 h-px bg-[var(--app-soft-line)]" /> : null}
            </div>
          );
        })}

        <div className="mt-auto">
          <NavLink item={SETTINGS_ITEM} collapsed={isSidebarCollapsed} />
        </div>
      </nav>

      <button
        type="button"
        onClick={toggleSidebar}
        className="mt-3 flex min-h-9 items-center gap-2 rounded-md px-2.5 py-2 text-xs text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
        aria-label={isSidebarCollapsed ? "Sidebar genişlet" : "Sidebar daralt"}
      >
        {isSidebarCollapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        {!isSidebarCollapsed && "Daralt"}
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
            className="fixed right-7 bottom-7 z-30 hidden size-12 rounded-full bg-[var(--section-accent)] text-[#070a0f] shadow-[0_12px_36px_color-mix(in_srgb,var(--section-accent)_32%,transparent)] transition-transform hover:-translate-y-1 md:flex"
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
  const mobileItems = getMobilePrimaryItems();
  const moreItems = getOverflowNavigationItems();

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex h-[72px] items-stretch border-t border-[var(--app-line)] bg-[color-mix(in_srgb,var(--app-surface)_92%,transparent)] px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
      {mobileItems.map((item) => (
        <MobileNavLink key={item.href} item={item} />
      ))}

      <Sheet open={isMoreOpen} onOpenChange={setIsMoreOpen}>
        <SheetTrigger className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-semibold text-muted-foreground">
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

function getShellMode(pathname: string): "standard" | "content" | "focus" | "immersive" {
  if (isImmersiveRoute(pathname)) return "immersive";
  if (pathname.startsWith("/notlar")) return "content";
  if (pathname.startsWith("/gunluk")) return "focus";
  return "standard";
}

export function AppShell({
  examConfig,
  phase,
  disciplineScore,
  userEmail,
  activeInsight,
  programStartInfo,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const section = getSectionTheme(pathname);
  const shellMode = getShellMode(pathname);

  /*
   * TAM EKRAN DERS MODU (bkz. immersive-routes.ts).
   *
   * Kabuğun TAMAMI atlanır: topbar, sidebar, global FAB ve mobil tab bar hiç
   * render edilmez, böylece ders deneyimi gerçekten tam ekranı kullanır.
   * `CommandPalette` BİLEREK kalır: görsel ayak izi yoktur (yalnızca ⌘K ile
   * açılan bir dialog), ama kullanıcının bu moddan çıkışını tek bir kontrole
   * bağlı bırakmamak için navigasyon kaçış yolu olarak durur. Dersin kendi
   * minimal "geri" kontrolü ayrıca sayfa içinde bulunur.
   */
  if (isImmersiveRoute(pathname)) {
    return (
      <>
        <CommandPalette />
        {children}
      </>
    );
  }

  return (
    <div className="app-frame flex min-h-screen flex-col" data-section={section} data-shell-mode={shellMode}>
      <CommandPalette />
      <a
        href="#main-content"
        className="sr-only z-50 rounded-md bg-[var(--app-surface)] px-3 py-2 text-sm text-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:ring-2 focus:ring-ring/50"
      >
        İçeriğe geç
      </a>
      <TopBar
        examConfig={examConfig}
        phase={phase}
        disciplineScore={disciplineScore}
        userEmail={userEmail}
        activeInsight={activeInsight}
        programStartInfo={programStartInfo}
        section={section}
      />
      <div className="flex flex-1 bg-[var(--app-canvas)]">
        <DesktopSidebar />
        <main id="main-content" className="app-main min-w-0 flex-1 overflow-x-clip pb-[72px] md:pb-0">{children}</main>
      </div>
      <DesktopFab />
      <MobileTabBar />
    </div>
  );
}
