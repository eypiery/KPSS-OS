import { integer, pgTable, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";

/**
 * PUBLIC-WRITE-RATE-LIMIT-A — dayanıklı, kimlik başına yazma hız-sınırı
 * sayaçları (hem anonim `anon:<hash>:<policy>` hem doğrulanmış
 * `user:<uuid>:<policy>` anahtarları). Tek atomik `INSERT ... ON CONFLICT
 * DO UPDATE ... RETURNING` yolu kullanılır; `(limiter_key, window_start)`
 * benzersiz kısıtı hem çakışma hedefi hem de tek gereken arama indeksidir
 * (ayrı ikincil indeks YOK — bu tablo yazma-ağırlıklıdır).
 */
export const writeRateLimits = pgTable(
  "write_rate_limits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    limiterKey: varchar("limiter_key", { length: 255 }).notNull(),
    windowStart: timestamp("window_start", { withTimezone: true, mode: "date" }).notNull(),
    requestCount: integer("request_count").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => ({
    keyWindowKey: unique("write_rate_limits_key_window_key").on(table.limiterKey, table.windowStart),
  }),
);
