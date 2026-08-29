"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

export type MotionPreference = "system" | "full" | "reduced";

const STORAGE_KEY = "cog01:motion";
const VALUES: MotionPreference[] = ["system", "full", "reduced"];

interface MotionContextValue {
  preference: MotionPreference;
  setPreference: (next: MotionPreference) => void;
  /**
   * Kök öğeye basılacak `data-motion` değeri.
   *
   * "system" seçiliyken ÖZNİTELİK HİÇ BASILMAZ — karar CSS'teki
   * `prefers-reduced-motion` media query'sine kalır. Böylece JS çalışmasa bile
   * varsayılan davranış işletim sistemi tercihine uyar; öznitelik yalnızca
   * kullanıcının AÇIK seçimi olduğunda devreye girip o kuralı ezer.
   */
  attribute: "full" | "reduced" | undefined;
}

const MotionContext = createContext<MotionContextValue | null>(null);

function readStored(): MotionPreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return VALUES.includes(stored as MotionPreference) ? (stored as MotionPreference) : "system";
  } catch {
    return "system";
  }
}

export function MotionPreferenceProvider({ children }: { children: ReactNode }) {
  /*
   * Sunucu render'ı ile ilk istemci render'ı AYNI olmalı, bu yüzden başlangıç
   * değeri her zaman "system". Kayıtlı tercih ilk efektte okunur; hydration
   * uyuşmazlığı oluşmaz.
   */
  const [preference, setPreferenceState] = useState<MotionPreference>("system");

  useEffect(() => {
    setPreferenceState(readStored());
  }, []);

  const setPreference = useCallback((next: MotionPreference) => {
    setPreferenceState(next);
    try {
      // "system" = tercih yok; kaydı silmek varsayılana dönmenin doğru yolu.
      if (next === "system") window.localStorage.removeItem(STORAGE_KEY);
      else window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* özel mod / kapalı depolama: tercih yalnızca bu oturumda yaşar */
    }
  }, []);

  const value = useMemo<MotionContextValue>(
    () => ({
      preference,
      setPreference,
      attribute: preference === "system" ? undefined : preference,
    }),
    [preference, setPreference],
  );

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
}

export function useMotionPreference(): MotionContextValue {
  const context = useContext(MotionContext);
  if (!context) throw new Error("useMotionPreference, MotionPreferenceProvider içinde kullanılmalı.");
  return context;
}
