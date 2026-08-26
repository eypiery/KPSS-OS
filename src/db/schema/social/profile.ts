import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "../profiles";
import { accountVisibilityEnum } from "./enums";

/**
 * SOCIAL-S1 — `social_profiles`: KİMLİK (`profiles`, ke_role/governance)
 * tablosundan BİLEREK AYRI bir tablo. `profiles` güvenlik/iç durum taşır
 * (bkz. o dosyanın P1-Ea yorumu: "Sosyal/oyunlaştırma alanları BİLEREK
 * yok"); bu tablo yalnızca PUBLIC/sosyal olarak projekte edilmesi güvenli
 * kolonlar içerir. Bu ayrım, "social profile okuması asla email/internal
 * alan sızdırmaz" gereksinimini bir allowlist/projection disipliniyle değil,
 * YAPISAL olarak garanti eder — hassas kolon bu tabloda hiç YOK.
 *
 * `user_id` PK + doğrudan `auth.users(id)` ON DELETE CASCADE — `profiles`
 * ile birebir aynı desen (P1-Ea). Satır `handle_new_user()` trigger'ı
 * tarafından (migration 0038, `profiles` INSERT'iyle AYNI transaction'da)
 * oluşturulur — application kodu asla doğrudan INSERT etmez (bkz. RLS: bu
 * tabloda `authenticated` için INSERT policy'si BİLEREK yok).
 *
 * `username`/`display_name`/`bio`/`avatar_url` hepsi NULLABLE: yeni bir
 * kullanıcının profili, o kullanıcı `updateMySocialProfile` ile bilinçli
 * olarak doldurana kadar "tamamlanmamış" durumda kalır — auto-provisioning
 * anında uydurma bir görünen ad/kullanıcı adı ATANMAZ. CHECK kısıtları
 * bu yüzden hepsi `... is null or ...` biçiminde: Postgres zaten NULL için
 * bir CHECK'i otomatik geçirir, ama okunurluk için açık yazılır.
 */
export const socialProfiles = pgTable(
  "social_profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    /** Kanonik normalize edilmiş biçimde saklanır (bkz. `domain/social/username.ts`) — display casing YOK (S1 kapsamı). */
    username: text("username"),
    displayName: text("display_name"),
    bio: text("bio"),
    avatarUrl: text("avatar_url"),
    accountVisibility: accountVisibilityEnum("account_visibility").notNull().default("public"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Normal UNIQUE yeterli (functional lower(username) index GEREKMEZ) —
    // uygulama katmanı her zaman zaten normalize edilmiş (küçük harf) değeri
    // yazar; DB, eşzamanlı iki farklı-case istekten yalnızca birini kabul
    // eder çünkü ikisi de AYNI normalize edilmiş satıra dönüşmüştür (S1 §5
    // "concurrent duplicate username claim" gereksinimi bu yüzden ek bir
    // advisory lock olmadan, salt UNIQUE ile karşılanır).
    unique("social_profiles_username_key").on(table.username),
    check(
      "social_profiles_username_format_check",
      sql`${table.username} is null or ${table.username} ~ '^[a-z0-9_.]{3,30}$'`,
    ),
    check(
      "social_profiles_display_name_length_check",
      sql`${table.displayName} is null or char_length(${table.displayName}) between 1 and 50`,
    ),
    check("social_profiles_bio_length_check", sql`${table.bio} is null or char_length(${table.bio}) <= 160`),
  ],
);
