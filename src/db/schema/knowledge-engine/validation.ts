import { sql } from "drizzle-orm";
import { bigint, boolean, check, pgEnum, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { validationResultKindEnum } from "./enums";

/**
 * Validation §4.1 dokuz sabit seviye — Architecture §3.2'nin dokuz
 * satırlık tablosunda ayrı bir enum satırı olarak yer almaz, ama Sprint
 * 0'da dondurulmuş `VALIDATION_LEVEL_VALUES` (shared/validation-report.ts)
 * ile birebir tutarlıdır.
 */
export const validationLevelEnum = pgEnum("validation_level", [
  "L1_SYNTAX",
  "L2_STRUCTURE",
  "L3_SEMANTIC",
  "L4_REFERENCE",
  "L5_GRAPH",
  "L6_PEDAGOGICAL",
  "L7_EDITORIAL",
  "L8_AI",
  "L9_GOVERNANCE",
]);

/** Validation §6 — Sprint 0'da dondurulmuş `VALIDATION_CATEGORY_VALUES` ile birebir tutarlı */
export const validationCategoryEnum = pgEnum("validation_category", ["mandatory", "warning", "informational"]);

/**
 * `validation_rule` — Validation §7.0; Technical Architecture §2.9, §3.3.
 *
 * `VAL-####` ↔ kaynak kod eşlemesi. Bu tablo kural İÇERİĞİ taşımaz,
 * yalnızca eşleme taşır (Validation "Zero New Rules"). İçerik, seed
 * aşamasında Validation Rules kayıt defterinden yüklenir (Architecture
 * §4.2) — bu sprintte seed YAZILMAZ (madde 25).
 */
export const validationRule = pgTable(
  "validation_rule",
  {
    valId: text("val_id").primaryKey(),
    sourceCode: text("source_code").notNull(),
    level: validationLevelEnum("level").notNull(),
    category: validationCategoryEnum("category").notNull(),
    overridable: boolean("overridable").notNull(),
  },
  (table) => [
    // Validation §7.0.4 aralık şeması: VAL-1xxx (Syntax) … VAL-9xxx (Governance)
    check("validation_rule_val_id_format_check", sql`${table.valId} ~ '^VAL-[1-9][0-9]{3}$'`),
  ],
);

/**
 * `validation_result` — Validation §11, §16.3; Technical Architecture §2.9, §3.3.
 *
 * `entity_ref` KASITLI OLARAK FK DEĞİLDİR — doğrulanan varlık birden çok
 * agregat tipinden (Fact Node, Block, Page, ...) biri olabilir (polimorfik).
 */
export const validationResult = pgTable("validation_result", {
  id: uuid("id").primaryKey().defaultRandom(),
  /**
   * Monotonik ekleme sırası — Final Audit Finding 1 (migration 0013).
   * `findLatestForEntity` "en son" sonucu döndürmek için DETERMİNİSTİK bir
   * sıralama anahtarına muhtaçtır; önceki `ORDER BY version DESC` bozuktu:
   * `version` (a) leksikografik text karşılaştırması yapıyordu ("2.0.0" >
   * "10.0.0" — semantik olarak YANLIŞ) ve (b) migration 0012'den beri her
   * satırda NULL'dır (persist içerik sürümü taşımaz) — NULL'lar DESC'te öne
   * geçer ve aralarında ikincil anahtar olmadığından "en son" TANIMSIZ olur
   * (canlı DB probu: `ORDER BY v DESC` → [null, "2.0.0", "10.0.0", "1.0.0"]).
   * `GENERATED ALWAYS AS IDENTITY` her INSERT'te kesinlikle artan bir değer
   * verir (saat çözünürlüğü ikilemi olmadan) — `ORDER BY seq DESC` her zaman
   * son eklenen satırı verir. Yalnızca-iç sıralama metadata'sıdır; domain
   * `ValidationRunResult` şekline ASLA yansımaz (bkz. `toDomainShape`).
   */
  seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
  entityRef: text("entity_ref").notNull(),
  /**
   * Doğrulanan İÇERİĞİN sürümü — NULLABLE (migration 0012, persist-blocker
   * kök neden düzeltmesi): frozen `persist(entityRef, result)` sözleşmesi
   * içerik sürümü TAŞIMAZ ve taşıyamaz da — Concept/Page'in içerik sürümü
   * kavramı hiç YOKTUR (bkz. page.ts "Sürümü yoktur"), Block/FactNode'un
   * `latest_published_version`ı ise doğrulamanın en çok koştuğu draft/review
   * fazlarında NULL'dur. Önceki NOT NULL, var olmayan bir değeri talep
   * ediyordu (Sprint 1 kısıt hatası); Architecture §3.3 kolonu listeler ama
   * NOT NULL şart koşmaz. NULL = "bu koşu sürüm-bağlı değildi" (dürüst değer).
   */
  version: text("version"),
  overall: validationResultKindEnum("overall").notNull(),
  /** `violated codes[]` — Validation §11.1 */
  violatedCodes: text("violated_codes").array().notNull(),
  /** `loci[]` — ihlalin bulunduğu yerler */
  loci: text("loci").array().notNull(),
  registryVersion: text("registry_version").notNull(),
});
