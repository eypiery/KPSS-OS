/**
 * Çalışma Notlarım okuma ilerlemesi — yalnızca istemci tarafı (localStorage).
 * Bilinçli olarak DB'ye/settings'e yazılmıyor: bu sprintte Dashboard/Workbook
 * entegrasyonu kapsam dışı (görev talimatı) ve bu tamamen istemciye özel,
 * tek-kullanıcı UI tercihidir (bkz. `stores/ui-store.ts` ile aynı ilke —
 * Bölüm 18/20: sunucu verisi istemci store'una kopyalanmaz; burada da
 * tersine, bu saf istemci durumu sunucuya taşınmaz).
 */
export const READING_PROGRESS_KEY = "kpss-os:notlar:progress";

export type ReadingProgress = {
  dersSlug: string;
  konuSlug: string;
  scrollY: number;
};

export function readProgress(): ReadingProgress | null {
  try {
    const raw = window.localStorage.getItem(READING_PROGRESS_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ReadingProgress;
  } catch {
    return null;
  }
}

export function writeProgress(progress: ReadingProgress): void {
  try {
    window.localStorage.setItem(READING_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Depolama dolu/erişilemez — sessizce yut (kritik olmayan UX iyileştirmesi).
  }
}
