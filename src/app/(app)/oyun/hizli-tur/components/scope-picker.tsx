"use client";

import { cn } from "@/lib/utils";
import type { GameCatalog } from "../../scope";
import type { RunScope } from "../../engine/types";

type ScopePickerProps = {
  catalog: GameCatalog | null;
  scope: RunScope;
  onChange: (scope: RunScope) => void;
  disabled?: boolean;
};

function Chip({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--oyun-accent)] disabled:opacity-50 sm:min-h-9",
        active
          ? "border-[var(--oyun-accent)] bg-[color-mix(in_srgb,var(--oyun-accent)_14%,var(--app-surface))] font-semibold text-foreground"
          : "border-[var(--oyun-line)] bg-[var(--app-surface)] text-foreground hover:border-[var(--oyun-accent)] hover:bg-[var(--app-hover)]",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Kapsam seçimi: karışık / ders / konu.
 *
 * Sayılar gerçek havuzdan gelir; oynanabilir sorusu olmayan hiçbir ders veya
 * konu listede GÖRÜNMEZ (sayılar Content API'den gelir). Böylece
 * seçilebilen her seçenek gerçekten oynanabilir — "başlat"a basınca boş
 * çıkan bir seçenek yoktur.
 */
export function ScopePicker({ catalog, scope, onChange, disabled }: ScopePickerProps) {
  // İçerik servisi kapalıysa sahte bir liste gösterilmez.
  if (!catalog) return null;

  const activeSubjectSlug = scope.mode === "karisik" ? null : scope.subjectSlug;
  const activeSubject = catalog.subjects.find((subject) => subject.slug === activeSubjectSlug) ?? null;

  return (
    <div className="flex flex-col gap-3">
      <p className="oyun-feedback-label">Kapsam</p>

      <div className="flex flex-wrap gap-2">
        <Chip active={scope.mode === "karisik"} disabled={disabled} onClick={() => onChange({ mode: "karisik" })}>
          Karışık
          <span className="text-xs tabular-nums text-muted-foreground">{catalog.totalItems}</span>
        </Chip>

        {catalog.subjects.map((subject) => (
          <Chip
            key={subject.slug}
            active={activeSubjectSlug === subject.slug}
            disabled={disabled}
            onClick={() => onChange({ mode: "ders", subjectSlug: subject.slug })}
          >
            {subject.label}
            <span className="text-xs tabular-nums text-muted-foreground">{subject.itemCount}</span>
          </Chip>
        ))}
      </div>

      {activeSubject && (
        <div className="flex flex-col gap-2 border-t border-[var(--app-soft-line)] pt-3">
          <p className="text-xs text-muted-foreground">{activeSubject.label} konuları</p>
          <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto pb-1">
            <Chip
              active={scope.mode === "ders"}
              disabled={disabled}
              onClick={() => onChange({ mode: "ders", subjectSlug: activeSubject.slug })}
            >
              Tüm ders
            </Chip>
            {activeSubject.topics.map((topic) => (
              <Chip
                key={topic.slug}
                active={scope.mode === "konu" && scope.topicSlug === topic.slug}
                disabled={disabled}
                onClick={() =>
                  onChange({ mode: "konu", subjectSlug: activeSubject.slug, topicSlug: topic.slug })
                }
              >
                <span className="max-w-[16rem] truncate">{topic.title}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{topic.itemCount}</span>
              </Chip>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
