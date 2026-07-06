import { sql } from "drizzle-orm";
import { timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Her tabloda tekrarlanan ortak kolonlar (Bölüm 10 giriş cümlesi):
 * id, user_id, created_at, updated_at.
 *
 * user_id varsayılanı `auth.uid()`dir — kullanıcı-bağlamlı server action'larda
 * geçerlidir. Cron/service-role yazımlarında `auth.uid()` NULL döner; bu
 * yüzden cron kodu `user_id`yi HER ZAMAN açıkça `env.OWNER_USER_ID` ile verir,
 * asla bu default'a güvenmez (Bölüm 8 ilke 3, RT2-07).
 */
export function ownerColumns() {
  return {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  };
}

/** Tüm `date` kolonlarının varsayılanı — çıplak now()::date/CURRENT_DATE yasak (RT2-03). */
export const APP_TODAY_DEFAULT = sql`app_today()`;
