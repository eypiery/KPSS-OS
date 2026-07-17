import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { concept } from "./concept";
import { volatilityTierEnum } from "./enums";
import { keOwnedColumns, semanticVersionCheck } from "./common";

/**
 * Fact Node — Content Spec §4.5, §6.4; Technical Architecture §2.1, §3.3.
 *
 * `scope` KASITLI OLARAK yoktur — Fact Node lokal-bağımsızdır (§21.4, R2-01).
 *
 * Kanonik kaynak — `fact_node` üzerinde KOLON DEĞİLDİR (B-2 çözümü,
 * Technical Architecture §2.1, §3.3 güncellemesi). Bir Fact Node'un kanonik
 * kaynağı, o olguyu `cited_fact_nodes` ile atıf yapan bir `reference` bloğu
 * (`source_identity` = ad + otorite + tarih, REF-01/REF-02; Block Types §6.7)
 * ile temsil edilir; varlığı/geçerliliği `M-05` doğrulama kuralıyla
 * güvence altına alınır. Yön kaynak→olgu'dur (reference bloğu tarafında),
 * bu yüzden `fact_node` tablosunda saklı bir işaretçi gerekmez. Tablo bu
 * haliyle tamdır.
 */
export const factNode = pgTable(
  "fact_node",
  {
    ...keOwnedColumns(),
    conceptId: uuid("concept_id")
      .notNull()
      .references(() => concept.id, { onDelete: "restrict" }),
    volatilityTier: volatilityTierEnum("volatility_tier").notNull(),
    /** Türetilmiş işaretçi — gerçek kaynak `fact_node_version` satırlarıdır (Architecture §3.4) */
    latestPublishedVersion: text("latest_published_version"),
  },
  (table) => [
    index("fact_node_concept_id_idx").on(table.conceptId),
    index("fact_node_volatility_tier_idx").on(table.volatilityTier),
    check(
      "fact_node_latest_published_version_format_check",
      sql`${table.latestPublishedVersion} IS NULL OR ${table.latestPublishedVersion} ~ '^[0-9]+\\.[0-9]+\\.[0-9]+$'`,
    ),
  ],
);

/**
 * Immutable — Content Spec §9.3, §19.2. Yayınlanmış sürüm asla yerinde
 * değiştirilemez.
 *
 * Full Red Team Finding 7: `onDelete` önceden `cascade`ydi — bu, "immutable"
 * bir sürüm geçmişinin, üst `fact_node` silindiğinde SESSİZCE kaybolmasına
 * izin verirdi (Architecture §3.4 PINNED referanslar bu satırların
 * kalıcılığını varsayar). `concept_lifecycle_event` (kavramsal olarak
 * benzer, "üst silinemez eğer geçmişi varsa" kaydı) zaten `restrict`
 * kullanıyordu — `restrict` burada da TUTARLI ve daha güvenli seçimdir.
 */
export const factNodeVersion = pgTable(
  "fact_node_version",
  {
    factNodeId: uuid("fact_node_id")
      .notNull()
      .references(() => factNode.id, { onDelete: "restrict" }),
    version: text("version").notNull(),
    canonicalValue: text("canonical_value").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("fact_node_version_fact_node_id_version_key").on(table.factNodeId, table.version),
    semanticVersionCheck("fact_node_version_version_format_check", table.version),
  ],
);
