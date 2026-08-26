import {
  normalizeUsername,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
} from "@/domain/social/username";

/**
 * SOCIAL-S8B — Mention parsing and normalization domain policy.
 *
 * Saf, izomorfik (I/O yok, DB yok), hem client hem server tarafında
 * güvenle çalışabilen mention ayrıştırma kuralları.
 */

export const MAX_MENTIONS_PER_TEXT = 10;
export const MAX_MENTION_SCAN_LENGTH = 5000;

/**
 * Kullanıcı adı karakter kümesi: a-z, 0-9, _, . (3-30 karakter).
 * Regex sınır kuralları:
 * - `@` karakterinin önünde string başı veya non-word/non-dot bir karakter olmalı `(?:^|[^\w.])` (böylece `user@gmail.com` gibi e-postalar elenir).
 * - `@` sonrasında 3-30 karakterlik geçerli token aranır `([a-zA-Z0-9_.]{3,30})`.
 * - Token sonrasında kelime/nokta dışı karakter veya string sonu olmalı `(?=[^\w.]|$)`.
 * - Bounded quantifier'lar ile ReDoS riski sıfırdır (kesinlikle lineer O(N)).
 */
const MENTION_REGEX = /(?:^|[^\w.])@([a-zA-Z0-9_.]{3,30})(?=[^\w.]|$)/g;

/** Küçük harf ASCII, rakam, alt çizgi, nokta. */
const VALID_MENTION_TOKEN_PATTERN = /^[a-z0-9_.]+$/;

/**
 * Bir metin içindeki `@username` etiketlerini bulur, kanonik küçük harfe
 * dönüştürür, yinelenenleri temizler ve üst sınıra (`MAX_MENTIONS_PER_TEXT`)
 * göre dilimler.
 *
 * E-posta adreslerini (`info@kpss.com`) ayıklar (öncesinde kelime karakteri olduğu için).
 * Cümle sonu noktalama işaretlerini (`@ali!`, `@ayse,`, `(@veli)`) temizler.
 */
export function extractSocialMentions(text: string | null | undefined): string[] {
  if (!text || typeof text !== "string") return [];

  // Patolojik girdilere karşı üst sınır
  const boundedText = text.length > MAX_MENTION_SCAN_LENGTH ? text.slice(0, MAX_MENTION_SCAN_LENGTH) : text;

  const mentions: string[] = [];
  const seen = new Set<string>();

  // Reset regex state for global search
  MENTION_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = MENTION_REGEX.exec(boundedText)) !== null) {
    const rawToken = match[1];
    // Cümle sonundaki ardışık noktaları temizle (ör. "Tebrikler @ali." -> "ali")
    const cleaned = rawToken.replace(/\.+$/, "");
    if (cleaned.length < USERNAME_MIN_LENGTH || cleaned.length > USERNAME_MAX_LENGTH) {
      continue;
    }

    const normalized = normalizeUsername(cleaned);
    if (!VALID_MENTION_TOKEN_PATTERN.test(normalized)) {
      continue;
    }

    if (!seen.has(normalized)) {
      seen.add(normalized);
      mentions.push(normalized);
      if (mentions.length >= MAX_MENTIONS_PER_TEXT) {
        break;
      }
    }
  }

  return mentions;
}

/**
 * SOCIAL-S12B — `application/social/mentions.ts`teki iki çözümleyicinin
 * (UI-hint okuması + güvenilir kalıcılık) PAYLAŞTIĞI saf temizleme adımı:
 * normalize et, uzunluğa göre filtrele, yinelenenleri at, üst sınıra göre
 * dilimle. DB'ye HİÇ dokunmaz — iki çözümleyicinin ayrıştığı tek şey HANGİ
 * sorguyu/filtreyi çalıştırdıklarıdır, bu hazırlık adımı DEĞİL.
 */
export function cleanMentionUsernames(rawUsernames: string[]): string[] {
  return Array.from(
    new Set(
      rawUsernames
        .map((u) => normalizeUsername(u))
        .filter((u) => u.length >= USERNAME_MIN_LENGTH && u.length <= USERNAME_MAX_LENGTH),
    ),
  ).slice(0, MAX_MENTIONS_PER_TEXT);
}
