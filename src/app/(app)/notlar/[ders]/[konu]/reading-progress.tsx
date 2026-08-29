"use client";

import { useEffect, useRef } from "react";
import { readProgress, writeProgress } from "../../reading-progress-storage";

const SCROLL_SAVE_DEBOUNCE_MS = 200;

/**
 * Görsel çıktısı yok — yalnızca "son açılan konu/ders + scroll pozisyonu"
 * yan etkisini yönetir (görev talimatı: "Kaydedilecek: Son açılan konu,
 * Son açılan ders, Scroll pozisyonu"). Aynı konuya dönüşte scroll'u geri
 * yükler; farklı bir konudaysa üstten başlar (doğal davranış).
 */
export function ReadingProgress({ dersSlug, konuSlug }: { dersSlug: string; konuSlug: string }) {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const saved = readProgress();
    if (saved && saved.dersSlug === dersSlug && saved.konuSlug === konuSlug && saved.scrollY > 0) {
      window.scrollTo({ top: saved.scrollY });
    } else {
      writeProgress({ dersSlug, konuSlug, scrollY: 0 });
    }

    function handleScroll() {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => {
        writeProgress({ dersSlug, konuSlug, scrollY: window.scrollY });
      }, SCROLL_SAVE_DEBOUNCE_MS);
    }

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [dersSlug, konuSlug]);

  return null;
}
