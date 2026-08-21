import { pgEnum, pgSchema, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { ROLE_VALUES } from "@/domain/knowledge-engine/shared/roles";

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
 * P2-A (AUTHZ-02 / C-16) — Knowledge Engine governance rolü. Governance §4
 * rol kümesinin (`@/domain/knowledge-engine/shared/roles`, tek doğruluk
 * kaynağı — burada yeniden yazılmaz) DB'ye yansıması. KASITLI OLARAK genel
 * bir "app role" (admin/user gibi) DEĞİLDİR — bu proje şu an başka hiçbir
 * genel yetki kavramı gerektirmiyor (öğrenci akışlarının tamamı zaten
 * sahiplik-bazlı RLS ile korunuyor, bkz. AUTHZ-03). `ke_role` yalnızca
 * Knowledge Engine governance/review yüzeyi için anlam taşır.
 */
export const keRoleEnum = pgEnum("ke_role", ROLE_VALUES);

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
 *
 * `keRole` (P2-A, migration 0034) — NULLABLE, varsayılan NULL. NULL = bu
 * kullanıcının hiçbir Knowledge Engine governance rolü yok (KPSS-OS'a
 * kaydolan normal öğrencilerin ezici çoğunluğu için doğru/güvenli
 * varsayılan — en az ayrıcalıklı durum, bkz. Security Invariants C-16
 * kapanışı). Yalnızca `handle_new_user()`/migration bootstrap'i bu alanı
 * yazar; hiçbir "use server" action'ı `profiles`e UPDATE yapmaz (RLS: bu
 * tabloda authenticated rolüne UPDATE policy'si BİLEREK yok, bkz. 0022) —
 * bu, kullanıcının kendi rolünü sıradan bir profil/settings güncelleme
 * yolundan asla değiştiremeyeceğini DB seviyesinde garanti eder.
 */
export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  keRole: keRoleEnum("ke_role"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
