import { integer, pgEnum, pgTable, text, timestamp, uuid, index } from "drizzle-orm/pg-core";
import { duplicateCheckOutcomeEnum } from "./enums";
import { semanticVersionCheck } from "./common";

/**
 * Değişim büyüklüğü — Content Spec §9.5 çözümleme politikası tablosunun
 * (MAJOR/MINOR/PATCH) kapalı kümesi. Architecture §3.2'nin dokuz satırlık
 * tablosunda ayrı satır değildir, ama Sprint 0'da dondurulmuş
 * `StaleDependencyQueueEntry.changeMagnitude` ("major"|"minor"|"patch")
 * ile birebir tutarlıdır.
 */
export const changeMagnitudeEnum = pgEnum("change_magnitude", ["major", "minor", "patch"]);

/**
 * Stale Dependency Queue — Content Spec §9.5; Technical Architecture §2.9, §3.3.
 *
 * `ref_source`/`target` KASITLI OLARAK FK DEĞİLDİR: kaynak/hedef, birden
 * çok agregat tipini (Fact Node, Block, ...) kapsayan polimorfik bir
 * referanstır; Architecture §3.3 bu iki kolon için `references(...)`
 * belirtmez.
 *
 * `sla_state` serbest metindir — kesin SLA değerleri Governance/ops
 * tarafından yapılandırılır, burada dondurulmaz (Architecture §13.6).
 */
export const staleDependencyQueue = pgTable(
  "stale_dependency_queue",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    refSource: text("ref_source").notNull(),
    target: text("target").notNull(),
    pinnedVersion: text("pinned_version").notNull(),
    latestVersion: text("latest_version").notNull(),
    changeMagnitude: changeMagnitudeEnum("change_magnitude").notNull(),
    ownerId: uuid("owner_id").notNull(),
    slaState: text("sla_state").notNull(),
  },
  (table) => [
    index("stale_dependency_queue_magnitude_owner_idx").on(table.changeMagnitude, table.ownerId),
    semanticVersionCheck("stale_dependency_queue_pinned_version_format_check", table.pinnedVersion),
    semanticVersionCheck("stale_dependency_queue_latest_version_format_check", table.latestVersion),
  ],
);

/**
 * Duplicate Prevention Check sonucu — Content Spec §17.6; Block Types §5.14.
 *
 * Sprint 0'da dondurulmuş `DuplicateCheckResult` domain tipiyle (yalnızca
 * `id` + `outcome`) tutarlı, minimal tutulmuştur — hangi oluşturma
 * girişimine ait olduğunu taşıyan bir alan (`entity_ref` vb.) HİÇBİR
 * frozen belgede `duplicate_check`in "Key columns" olarak verilmez;
 * eklenmesi belgede olmayan alan icat etmek olurdu.
 */
export const duplicateCheck = pgTable("duplicate_check", {
  id: uuid("id").primaryKey().defaultRandom(),
  outcome: duplicateCheckOutcomeEnum("outcome").notNull(),
});

/**
 * Content Health Metric — Content Spec §19.7; Technical Architecture §2.9, §3.3.
 * Periyodik anlık görüntü (snapshot); belgede ayrı bir `id` kolonu
 * verilmez, ancak zaman-serisi kaydı olduğu için sentetik `id` PK
 * kullanılmıştır (concept_lifecycle_event ile aynı gerekçe).
 */
export const contentHealthMetric = pgTable("content_health_metric", {
  id: uuid("id").primaryKey().defaultRandom(),
  orphanCount: integer("orphan_count").notNull(),
  ownerlessCount: integer("ownerless_count").notNull(),
  staleCount: integer("stale_count").notNull(),
  brokenRefCount: integer("broken_ref_count").notNull(),
  measuredAt: timestamp("measured_at", { withTimezone: true }).notNull().defaultNow(),
});
