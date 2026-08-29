/**
 * TAM EKRAN DERS ROTALARI (immersive lesson mode)
 * ============================================================================
 *
 * Bu rotalarda uygulama kabuğu (topbar, sidebar, global FAB, mobil tab bar)
 * HİÇ render edilmez — kullanıcı "uygulama içinde bir sayfa"da değil, konunun
 * içinde olmalıdır. Karar tek yerde, burada verilir; `AppShell` yalnızca bu
 * yardımcıyı çağırır.
 *
 * NEDEN client-side pathname kontrolü (route group değil): `/notlar/[ders]/[konu]`
 * TEK bir dinamik rota ve konuların ÇOĞU normal kabuğu kullanmaya devam eder.
 * Ayrım bir yol deseni değil, tek tek konu kimliği olduğu için aynı URL'yi iki
 * ayrı route group'tan sunmak mümkün değildir (Next.js'te çakışma hatası verir).
 *
 * YENİ BİR TAM EKRAN DERS EKLERKEN: buraya tam yolu ekle ve ilgili `page.tsx`
 * dalında sayfanın kendi sarmalayıcısını (breadcrumb, workspace genişliği,
 * önceki/sonraki) atladığından emin ol.
 */
const IMMERSIVE_LESSON_PATHS: ReadonlySet<string> = new Set([
  "/notlar/turkce/TRK-01-sozcukte-anlam",
  "/notlar/turkce/TRK-02-cumlede-anlam",
  "/notlar/turkce/TRK-03-paragraf",
  "/notlar/turkce/TRK-04-sozel-mantik",
]);

/**
 * TAM EKRAN OYUN ROTALARI.
 *
 * Ders rotalarından AYRI bir liste, çünkü gerekçe farklıdır: ders sayfaları
 * tek tek konu kimliğine göre seçilirken, oyun rotalarının TAMAMI tanım
 * gereği tam ekrandır. Bir oyun ekranında kenar çubuğu/üst çubuk olması,
 * oyunu "içinde soru olan bir dashboard sayfası"na çevirir — bu fazın
 * kaçınmak istediği tam olarak budur. Çıkış oyunun kendi kontrolündedir
 * (onaylı "Çık" düğmesi) ve `CommandPalette` yedek kaçış yolu olarak kalır.
 *
 * `/oyun` (Oyun Merkezi) BİLEREK bu listede DEĞİLDİR: merkez normal bir
 * uygulama sayfasıdır, yalnızca TUR tam ekrandır.
 */
const IMMERSIVE_GAME_PREFIXES: readonly string[] = ["/oyun/hizli-tur"];

function normalizePath(pathname: string): string {
  // Sondaki eğik çizgi normalize edilir; "/a/b/" ile "/a/b" aynı rotadır.
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

export function isImmersiveLessonRoute(pathname: string): boolean {
  return IMMERSIVE_LESSON_PATHS.has(normalizePath(pathname));
}

export function isImmersiveGameRoute(pathname: string): boolean {
  const normalized = normalizePath(pathname.split("?", 1)[0]);
  return IMMERSIVE_GAME_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

/** Kabuğun tamamen atlanacağı her rota. */
export function isImmersiveRoute(pathname: string): boolean {
  return isImmersiveLessonRoute(pathname) || isImmersiveGameRoute(pathname);
}
