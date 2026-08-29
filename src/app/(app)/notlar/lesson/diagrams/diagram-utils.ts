/**
 * Tüm konu diyagramlarının paylaştığı sabitler — DRY (görev talimatı #11).
 * Renkler tema token'larına bağlıdır (`currentColor`/CSS custom property),
 * hardcode hex yok; dark/light tema otomatik uyar.
 */

/** Öğretici (renkli, "kanıtlayan") elemanlara uygulanan hafif hover/focus parlaması. Yalnızca CSS. */
export const HOVER_HIGHLIGHT =
  "transition-[filter] duration-200 group-hover:[filter:drop-shadow(0_0_3px_currentColor)] group-focus-within:[filter:drop-shadow(0_0_3px_currentColor)]";

export const TEACH_PRIMARY = "var(--color-primary)";
export const TEACH_SUCCESS = "var(--color-success)";
export const TEACH_WARNING = "var(--color-warning)";
export const TEACH_DANGER = "var(--color-danger)";
