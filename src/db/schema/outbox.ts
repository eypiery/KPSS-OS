import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { domainOutboxEventTypeEnum } from "./enums";

/**
 * DB-SCALE-B — `domain_outbox`. Dayanıklı transactional outbox: önemli
 * domain mutasyonları (§3) İLE outbox satırı AYNI Postgres transaction'ında
 * commit edilir (§1/§4) — bu, YALNIZCA kaynak tablo üzerindeki AFTER INSERT/
 * DELETE/UPDATE trigger'larıyla (migration 0043) sağlanır, ASLA "önce iş
 * satırını commit et, sonra ayrı bir application-kod adımıyla outbox'a
 * yaz" deseniyle DEĞİL (§1 — çökme senaryosunda olay kaybı riski).
 *
 * `aggregate_id` BİLEREK `text` (uuid DEĞİL): bazı kaynak tabloların (ör.
 * `social_follows`, `social_post_likes`) TEK bir `id` kolonu yok, composite
 * PK var. Tek-PK'lı kaynaklar için düz bir UUID metni (`new.id::text`);
 * composite-PK'lı kaynaklar için `"<uuid>:<uuid>"` biçimli birleşik metin
 * saklanır — hangi biçimin geçerli olduğu `aggregate_type`e bağlıdır (bkz.
 * migration 0043'ün trigger yorumları).
 *
 * `event_type` başına DAHA FAZLA ayrım gerekiyorsa (ör. `social.follow.
 * changed`in "istek mi, kabul mü, kaldırma mı" olduğu) bu YENİ bir enum
 * değeri DEĞİL, `payload.action` alanıdır — §3 "do not add dozens of
 * speculative events", kapalı enum yalnızca gerçekten FARKLI bir olay
 * AİLESİ için büyür.
 */
export const domainOutbox = pgTable(
  "domain_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventType: domainOutboxEventTypeEnum("event_type").notNull(),
    aggregateType: text("aggregate_type").notNull(),
    aggregateId: text("aggregate_id").notNull(),
    // BİLEREK FK YOK (`auth.users`e DEĞİL). İlk tasarım `ON DELETE SET NULL`
    // ile FK'liydi (S2'nin provenance kolonlarıyla aynı "aktör silinse de
    // olay hayatta kalır" gerekçesi) — ama bu, DELETE trigger'larıyla (bkz.
    // migration 0043) çelişen bir kısıtlama üretti: bir kullanıcı silindiğinde
    // CASCADE onun social_posts/likes/comments/follows/study_sessions
    // satırlarını siler, bu da BENİM delete trigger'larımı tetikler — onlar
    // ise `actor_user_id = old.user_id` ile YENİ bir outbox satırı INSERT
    // eder; o `user_id` AYNI transaction'da (CASCADE'in kendisiyle) SİLİNMEKTE
    // olduğundan FK'ye referans veren bu YENİ INSERT ihlal oluşturur (ampirik
    // olarak `deleteTestAuthUser` sırasında keşfedildi — repodaki NEREDEYSE
    // HER entegrasyon testinin `afterEach`i bunu tetikler). FK olmadan bu
    // sorun yapısal olarak yok olur; değer yine de her zaman GÜVENİLİR bir
    // kaynaktan (SECURITY DEFINER trigger'ların NEW/OLD.user_id'si, asla
    // istemci girdisi) gelir — "sahte" bir actor_user_id riski gerçekte yok.
    actorUserId: uuid("actor_user_id"),
    // §6 — yalnızca kararlı kimlikler + küçük değişmez gerçekler; asla tüm
    // satır/e-posta/sır. Bounded: pratikte birkaç yüz byte'ı geçmez (trigger
    // fonksiyonları sabit, küçük bir alan kümesi yazar).
    payload: jsonb("payload").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    attemptCount: integer("attempt_count").notNull().default(0),
    // §11 — sınırlı/temizlenmiş metin; stack trace/sır YOK (bkz. `claimOutboxBatch`
    // uygulamasının hata-mesajı kırpma/temizleme mantığı).
    lastError: text("last_error"),
  },
  (table) => [
    check("domain_outbox_attempt_count_check", sql`${table.attemptCount} >= 0`),
    // DB-SCALE-B takeover §4B — sınırlar yalnızca uygulama koduna (`sanitizeOutboxError`
    // vb.) GÜVENMEZ; DB'nin KENDİSİ ikinci, bağımsız bir savunma katmanıdır.
    // `pg_column_size` ucuzdur (zaten depolanmış datum için sabit zamanlı
    // metadata okur, `octet_length(payload::text)`in aksine bir serialize/
    // cast GEREKTİRMEZ) — §15 "do not introduce expensive validation logic"
    // ile tutarlı. 2000 bayt, bu dosyadaki TÜM trigger payload'larının
    // (birkaç uuid + kısa metin alanı, tipik ~150-300 bayt) çok üzerinde
    // cömert bir tavan — yalnızca patolojik/gelecekteki bir hatayı yakalar.
    check("domain_outbox_payload_size_check", sql`pg_column_size(${table.payload}) <= 2000`),
    // Uygulama katmanı zaten 500 karaktere kırpar (`MAX_LAST_ERROR_LENGTH`,
    // `application/outbox.ts`) — DB CHECK'i AYNI sınırı, istemci/gelecekteki
    // bir call site bu kırpmayı ATLASA bile, yapısal olarak zorlar.
    check("domain_outbox_last_error_length_check", sql`char_length(${table.lastError}) <= 500`),
    // §19 — claim-batch sorgusu: `WHERE processed_at IS NULL ORDER BY
    // created_at, id LIMIT ?`. Partial index (yalnızca işlenmemiş satırlar)
    // — işlendikçe küçülen, sınırlı boyutlu bir "kuyruk" index'i.
    index("domain_outbox_unprocessed_idx")
      .on(table.createdAt, table.id)
      .where(sql`${table.processedAt} is null`),
  ],
);
