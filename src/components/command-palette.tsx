"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { BookOpenCheck, BookX, ClipboardList, CornerDownLeft, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { ANALIZ_ITEMS, NAV_ITEMS, SETTINGS_ITEM, type NavItem } from "@/components/shell/nav-items";

const QUICK_ACTIONS: NavItem[] = [
  { label: "Soru Girişi", href: "/gunluk", icon: BookOpenCheck, module: "study" },
  { label: "Yanlış Ekle", href: "/yanlislar?ekle=1", icon: BookX, module: "study" },
  { label: "Deneme Ekle", href: "/denemeler/yeni", icon: ClipboardList, module: "study" },
];

export function openCommandPalette() {
  window.dispatchEvent(new Event("open-command-palette"));
}

type PaletteEntry = NavItem & { group: "Git" | "Hızlı İşlem" };

const ALL_ENTRIES: PaletteEntry[] = [
  ...NAV_ITEMS.map((item) => ({ ...item, group: "Git" as const })),
  ...ANALIZ_ITEMS.map((item) => ({ ...item, group: "Git" as const })),
  { ...SETTINGS_ITEM, group: "Git" as const },
  ...QUICK_ACTIONS.map((item) => ({ ...item, group: "Hızlı İşlem" as const })),
];

/**
 * Raycast/Linear tarzı global komut paleti — ⌘K/Ctrl+K ile her yerden açılır,
 * ok tuşlarıyla gezinip Enter ile gidilir. Tüm girişler zaten birer sayfa
 * navigasyonu olduğundan (FAB'daki hızlı eylemler de dahil) ayrı bir eylem
 * modeline gerek yok — hepsi `router.push(href)`.
 */
export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleKeydown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    // TopBar'daki "Ara" butonu (klavyesiz/dokunmatik erişim) bu event'i
    // dispatch eder — palet kendi state'ini kendi tutar, dışarıdan prop
    // gerekmeden tetiklenebilir (Bölüm 23.2 deseniyle tutarlı: tek sorumluluk).
    function handleOpenEvent() {
      setOpen(true);
    }
    window.addEventListener("keydown", handleKeydown);
    window.addEventListener("open-command-palette", handleOpenEvent);
    return () => {
      window.removeEventListener("keydown", handleKeydown);
      window.removeEventListener("open-command-palette", handleOpenEvent);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      // Popup açılış animasyonu bir sonraki frame'e denk gelebiliyor;
      // input'un kesin odak alması için mikro-görev yeterli.
      queueMicrotask(() => inputRef.current?.focus());
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ALL_ENTRIES;
    return ALL_ENTRIES.filter((entry) => entry.label.toLowerCase().includes(q));
  }, [query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [filtered.length]);

  function go(entry: PaletteEntry | undefined) {
    if (!entry) return;
    setOpen(false);
    router.push(entry.href);
  }

  function handleInputKeydown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % Math.max(filtered.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + Math.max(filtered.length, 1)) % Math.max(filtered.length, 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(filtered[activeIndex]);
    }
  }

  const groups = useMemo(() => {
    const git = filtered.filter((e) => e.group === "Git");
    const actions = filtered.filter((e) => e.group === "Hızlı İşlem");
    return [
      { label: "Git", items: git },
      { label: "Hızlı İşlem", items: actions },
    ].filter((g) => g.items.length > 0);
  }, [filtered]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop
          className="fixed inset-0 z-50 bg-black/45 duration-150 supports-backdrop-filter:backdrop-blur-[2px] data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 dark:bg-black/65"
        />
        <DialogPrimitive.Popup
          aria-label="Komut paleti"
          className="fixed top-24 left-1/2 z-50 w-full max-w-[calc(100%-2rem)] -translate-x-1/2 overflow-hidden rounded-xl border border-[var(--app-line)] bg-popover text-popover-foreground shadow-2xl duration-150 ease-[var(--ease-premium)] outline-none sm:max-w-lg data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-open:slide-in-from-top-4 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleInputKeydown}
              aria-label="Sayfa veya eylem ara"
              placeholder="Sayfa veya eylem ara…"
              className="h-11 w-full bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:outline-none md:text-sm"
            />
          </div>

          <div className="max-h-80 overflow-y-auto p-1.5">
            {groups.length === 0 ? (
              <p className="px-2 py-6 text-center text-sm text-muted-foreground">Sonuç bulunamadı.</p>
            ) : (
              groups.map((group) => (
                <div key={group.label} className="flex flex-col gap-0.5 py-1">
                  <span className="px-2 py-1 text-xs font-semibold text-muted-foreground">{group.label}</span>
                  {group.items.map((entry) => {
                    const globalIndex = filtered.indexOf(entry);
                    const isActive = globalIndex === activeIndex;
                    const Icon = entry.icon;
                    return (
                      <button
                        key={entry.href}
                        type="button"
                        onClick={() => go(entry)}
                        onMouseEnter={() => setActiveIndex(globalIndex)}
                        className={cn(
                          "flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40",
                          isActive ? "bg-[var(--app-hover)] font-medium text-foreground" : "text-foreground",
                        )}
                      >
                        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="flex-1 truncate">{entry.label}</span>
                        {isActive && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <div className="flex items-center gap-3 border-t border-border px-3 py-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">↑↓</kbd> gezin
            </span>
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">↵</kbd> seç
            </span>
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">esc</kbd> kapat
            </span>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
