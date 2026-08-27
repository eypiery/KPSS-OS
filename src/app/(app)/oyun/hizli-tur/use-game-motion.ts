"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Kullanıcı azaltılmış hareket istiyor mu?
 *
 * CSS tarafı zaten `globals.css`teki genel kuralla halledilir; bu kanca
 * yalnızca JS'in kendi başına başlattığı şeyler için gereklidir (konfeti,
 * sayaç animasyonu). Sunucu render'ında her zaman `false` döner ve ilk
 * effect'te düzeltilir — böylece hidrasyon uyuşmazlığı olmaz.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);

    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

/**
 * Skorun hedefe doğru sayması. `requestAnimationFrame` ile tek bir döngü;
 * azaltılmış harekette (veya sekme arka plandayken) anında hedefe atlar.
 */
export function useCountUp(target: number, durationMs = 520): number {
  const reduced = usePrefersReducedMotion();
  const [value, setValue] = useState(target);
  const fromRef = useRef(target);

  useEffect(() => {
    const from = fromRef.current;
    if (reduced || from === target) {
      fromRef.current = target;
      setValue(target);
      return;
    }

    let frame = 0;
    const startedAt = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / durationMs);
      // easeOutCubic — hızlı başlar, yumuşak durur.
      const eased = 1 - (1 - progress) ** 3;
      setValue(Math.round(from + (target - from) * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
      else fromRef.current = target;
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs, reduced]);

  return value;
}
