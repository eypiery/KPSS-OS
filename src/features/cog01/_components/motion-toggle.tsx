"use client";

import styles from "../cog01.module.css";
import { useMotionPreference, type MotionPreference } from "../_lib/motion-preference";

const OPTIONS: { value: MotionPreference; label: string; hint: string }[] = [
  { value: "system", label: "Sistem", hint: "İşletim sistemindeki hareket tercihini izler" },
  { value: "full", label: "Hareketli", hint: "Bölüm giriş animasyonlarını göster" },
  { value: "reduced", label: "Azaltılmış", hint: "Bölüm giriş animasyonlarını kapat" },
];

/**
 * Yalnızca İÇERİK giriş animasyonlarını yönetir; harita öğretim animasyonları
 * bu tercihten etkilenmez. Erişilebilirlik ayarını sessizce atlamaz —
 * varsayılan "Sistem"dir ve hareket ancak kullanıcı açıkça seçerse açılır.
 */
export function MotionToggle() {
  const { preference, setPreference } = useMotionPreference();

  return (
    <div className={styles.motionToggle} role="radiogroup" aria-label="Sayfa giriş animasyonu">
      <span className={styles.motionToggleLabel}>Hareket</span>
      {OPTIONS.map((option) => {
        const active = preference === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={option.hint}
            className={[styles.motionToggleOption, active ? styles.motionToggleOptionActive : ""]
              .filter(Boolean)
              .join(" ")}
            onClick={() => setPreference(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
