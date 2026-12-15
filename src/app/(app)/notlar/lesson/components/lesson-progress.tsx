"use client";

import { useEffect, useState } from "react";

/**
 * Sayfa üstünde ince, sade bir ilerleme çubuğu (görev talimatı #4).
 * `IntersectionObserver` ile her `LessonSection`'ın (bkz. `data-lesson-section`
 * attribute'u, `lesson-section.tsx`) görüş alanına girdiği anı izler; en
 * yüksek görülen adımı (monoton artan — geri kaydırınca düşmez) yüzdeye
 * çevirir. Native tarayıcı API'si, yeni bağımlılık yok; tek bileşen, tek
 * state — `reading-progress.tsx`'teki "küçük, tek amaçlı efekt bileşeni"
 * deseniyle aynı ruhta. Kutlama/konfeti YOK (görev talimatı: oyunlaştırma
 * yasak) — yalnızca sayı ve ince bir çubuk.
 */
export function LessonProgress({ totalSections }: { totalSections: number }) {
  const [maxStepSeen, setMaxStepSeen] = useState(0);

  useEffect(() => {
    const elements = document.querySelectorAll("[data-lesson-section]");
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const step = Number(entry.target.getAttribute("data-lesson-section"));
          if (Number.isFinite(step)) {
            setMaxStepSeen((prev) => Math.max(prev, step));
          }
        }
      },
      // Bir bölüm, alt %60'ı viewport'un üst yarısını geçince "okundu" sayılır
      // — doğal okuma ilerlemesini taklit eder (herhangi bir piksel görünür
      // olması değil).
      { rootMargin: "0px 0px -60% 0px", threshold: 0 },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const percent = totalSections > 0 ? Math.round((Math.min(maxStepSeen, totalSections) / totalSections) * 100) : 0;

  return (
    <div className="sticky top-0 z-10 flex flex-col gap-1 rounded-xl border border-border bg-card p-3">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-[var(--motion-duration-base)] ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="text-xs text-muted-foreground tabular-nums">
        %{percent} · {Math.min(maxStepSeen, totalSections)}/{totalSections} bölüm
      </span>
    </div>
  );
}
