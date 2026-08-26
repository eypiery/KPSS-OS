import { DomainError } from "@/application/safe-error";

/**
 * SOCIAL-S3 §8/§11 — `(created_at, id)` keyset sayfalama, `getUserPostsCore`
 * (S2) VE `getHomeFeedCore` (S3) arasında paylaşılan TEK kanonik uygulama.
 * `relationships.ts`teki (S1) sayfalama BİLEREK buraya taşınmadı — o
 * imleç `(created_at, DİĞER kullanıcının id'si)` çiftini kodluyor (satırın
 * kendi PK'sı yok, composite PK'nın diğer yarısı kullanılıyor); burası ise
 * `social_posts.id` gibi satırın KENDİ PK'sını kodluyor — farklı bir şekil,
 * zorla ortak bir soyutlamaya sıkıştırmak (generic bir "id çıkarıcı" ekleyerek)
 * iki call site için de okunurluğü azaltırdı.
 */

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;

export function clampLimit(limit: number | undefined): number {
  if (!limit || limit < 1) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.trunc(limit), MAX_PAGE_SIZE);
}

export type ListPage<T> = { items: T[]; nextCursor: string | null };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Ham (henüz decode edilmemiş) imleç dizesi için üst sınır — S3 §9 "bound its decoded size", büyük/keyfi bir string'in hiç decode edilmeden reddedilmesini sağlar. */
const MAX_CURSOR_LENGTH = 300;

export function encodeCreatedAtIdCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`, "utf8").toString("base64url");
}

/**
 * S3 §9 — imleç güvenilmeyen istemci girdisidir: biçim, zaman damgası,
 * UUID ve uzunluk doğrulanır; SQL parçası veya keyfi decode edilmiş yapı asla
 * kabul edilmez (yalnızca iki alanlı, sabit ayraçlı düz metin biçimi).
 */
export function decodeCreatedAtIdCursor(cursor: string): { createdAt: Date; id: string } {
  if (cursor.length === 0 || cursor.length > MAX_CURSOR_LENGTH) {
    throw new DomainError("Geçersiz sayfalama imleci.");
  }

  let decoded: string;
  try {
    decoded = Buffer.from(cursor, "base64url").toString("utf8");
  } catch {
    throw new DomainError("Geçersiz sayfalama imleci.");
  }

  const parts = decoded.split("|");
  if (parts.length !== 2) throw new DomainError("Geçersiz sayfalama imleci.");
  const [iso, id] = parts;

  if (!UUID_PATTERN.test(id)) throw new DomainError("Geçersiz sayfalama imleci.");

  const createdAt = new Date(iso);
  if (Number.isNaN(createdAt.getTime()) || createdAt.toISOString() !== iso) {
    throw new DomainError("Geçersiz sayfalama imleci.");
  }

  return { createdAt, id };
}

/** `rows` limit+1 çekilmiş olmalı — son satırın varlığı "sonraki sayfa var" sinyali olarak kullanılır, ayrı bir COUNT sorgusu gerekmez. */
export function paginateByCreatedAtId<T extends { createdAt: Date; id: string }>(rows: T[], limit: number): ListPage<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? encodeCreatedAtIdCursor(items[items.length - 1].createdAt, items[items.length - 1].id) : null;
  return { items, nextCursor };
}
