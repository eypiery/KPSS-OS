import { pgEnum } from "drizzle-orm/pg-core";

/**
 * SOCIAL-S1 — Social domain durum makineleri (bkz. `schema/enums.ts`
 * dosya-üstü yorumundaki aynı ilke: taksonomiler DEĞİL, kapalı durum
 * kümeleri buraya `pgEnum` olarak yazılır).
 */

/** Hesap görünürlüğü — takip akışının (S1 §9) hangi dala gireceğini belirler. */
export const accountVisibilityEnum = pgEnum("account_visibility", ["public", "private"]);

/**
 * Takip ilişkisi durumu — `pending` yalnızca `private` hedef hesaplar için
 * üretilir (bkz. `follow.ts`). `rejected`/`cancelled` BİLEREK ayrı bir durum
 * DEĞİLDİR: reddetme/iptal, satırın kendisinin DELETE edilmesiyle ifade
 * edilir (S1 §9 "illegal state transitions imkânsız olmalı" ilkesi — geçmiş
 * bir red/iptal durumunu ayrıca modellemek gereksiz bir durum genişlemesi
 * olurdu, YAGNI).
 */
export const followStatusEnum = pgEnum("follow_status", ["pending", "accepted"]);
