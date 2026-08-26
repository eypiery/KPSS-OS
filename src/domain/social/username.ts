/**
 * SOCIAL-S1 §5 — kullanıcı adı politikası. `lib/auth/password-policy.ts` ile
 * aynı ilke: saf, izomorfik (I/O yok, DB'ye dokunmaz), hem application
 * katmanından hem gelecekte bir client formundan reuse edilebilir bir
 * "policy" modülü. DB-seviyeli benzersizlik/format CHECK kısıtı (migration
 * 0038) bu modülün BİR YEDEĞİ değil, ikinci, bağımsız bir savunma hattıdır —
 * bu dosya reddettiği için DB kısıtının asla tetiklenmeyeceğini varsaymaz.
 *
 * Rezerve liste BİLEREK burada, DB CHECK'i DEĞİL (S1 §15'in DB-seviyeli
 * örnekleri arasında yok): ürün rotaları/kavramları zamanla değişebilir,
 * bu listeyi bir migration'a hapsetmek her güncellemeyi bir DB değişikliğine
 * bağımlı kılardı (YAGNI/least-friction).
 */

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;

/** Küçük harf ASCII, rakam, alt çizgi, nokta — S1 §5 "safe allowed character set". */
const USERNAME_PATTERN = /^[a-z0-9_.]+$/;

/**
 * Uygulama route'larıyla (`src/app/(app)`, `src/app/(auth)`, `src/app/api`)
 * çakışabilecek segmentler + spec'in verdiği minimum küme + genel ürün/
 * sistem kavramları. Bu liste büyüyebilir — buraya eklemek bir migration
 * gerektirmez (yukarıdaki dosya-üstü not).
 */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  // Spec §5 minimum küme.
  "admin",
  "api",
  "auth",
  "login",
  "giris",
  "signup",
  "register",
  "system",
  "support",
  "kpss",
  "kpssos",
  "root",
  "null",
  "undefined",
  // Mevcut uygulama route segmentleri (src/app altında gerçekten var).
  "analiz",
  "ayarlar",
  "denemeler",
  "ders",
  "gunluk",
  "notlar",
  "program",
  "tekrarlar",
  "yanlislar",
  "kayit",
  "dashboard",
  "cron",
  // Sosyal/ürün kavramlarıyla çakışabilecek genel terimler.
  "settings",
  "profile",
  "profil",
  "sosyal",
  "social",
  "follow",
  "follows",
  "following",
  "followers",
  "block",
  "blocked",
  "notification",
  "notifications",
  "bildirim",
  "bildirimler",
  "help",
  "yardim",
  "about",
  "hakkinda",
  "iletisim",
  "contact",
  "terms",
  "kosullar",
  "privacy",
  "gizlilik",
  "static",
  "public",
  "assets",
  "favicon",
  "robots",
  "sitemap",
  "www",
  "mail",
  "email",
  "moderator",
  "moderasyon",
  "staff",
  "team",
  "official",
  "resmi",
  "you",
  "anonymous",
  "anon",
  "service",
  "webhook",
  "webhooks",
]);

/** Baştaki/sondaki boşluğu kırpar, küçük harfe çevirir — kanonik/karşılaştırılabilir biçim. */
export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * `normalized` (zaten `normalizeUsername` ile işlenmiş) için ilk ihlali
 * insan-okunur bir Türkçe mesaj olarak döner; geçerliyse `null`.
 */
export function usernameValidationError(normalized: string): string | null {
  if (normalized.length < USERNAME_MIN_LENGTH || normalized.length > USERNAME_MAX_LENGTH) {
    return `Kullanıcı adı ${USERNAME_MIN_LENGTH}-${USERNAME_MAX_LENGTH} karakter olmalı.`;
  }
  if (!USERNAME_PATTERN.test(normalized)) {
    return "Kullanıcı adı yalnızca küçük harf, rakam, alt çizgi (_) ve nokta (.) içerebilir.";
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return "Bu kullanıcı adı kullanılamaz.";
  }
  return null;
}
