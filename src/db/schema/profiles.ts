import { pgSchema, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * P1-Ea (Architecture v2.0 §7 "Identity") — Supabase'in kendi yönettiği
 * `auth.users` tablosuna salt-okunur bir referans. Bu proje o şemayı
 * OLUŞTURMAZ/YÖNETMEZ (`drizzle-kit generate` bu tablo için hiçbir DDL
 * üretmemelidir) — yalnızca `profiles.user_id`'nin FK hedefini doğru
 * şema-nitelikli (`auth.users`) olarak ifade edebilmek için tanımlanır.
 * Kasıtlı olarak `schema/index.ts` barrel'ından export edilmez.
 */
const authSchema = pgSchema("auth");
export const authUsers = authSchema.table("users", {
  id: uuid("id").primaryKey(),
});

/**
 * P1-Ea — Identity domain minimum state. `user_id` hem PK hem
 * `auth.users.id`'ye FK'dir: bu satırın kimliği zaten auth kullanıcısının
 * kimliğidir, ayrı bir `id` sütununa gerek yok (bire-bir ilişki PK ile
 * yapısal olarak zorlanır — ikinci bir unique constraint gerekmez).
 * Satır `handle_new_user()` trigger'ıyla (migration, auth.users üzerinde)
 * oluşturulur — application kodu asla doğrudan INSERT etmez (bkz. RLS:
 * authenticated rolüne INSERT policy'si kasıtlı olarak tanımlanmaz).
 * Sosyal/oyunlaştırma alanları (bio, avatar, XP, ...) BİLEREK yok —
 * bunlar Faz 2 Social/Gamification domain'lerine ait (Architecture v2.0 §5).
 */
export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
