import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { blockPlaneEnum, keStatusEnum, keSubjectEnum, resolutionModeEnum } from "./enums";
import { keOwnedColumns, scopeColumn, semanticVersionCheck } from "./common";
import { concept } from "./concept";
import { factNode } from "./fact-node";
import { learningObjective } from "./learning-objective";

/**
 * Ratifiye Block Type kayıt defteri — Block Types §3 (Registry), birebir.
 * 12 Core + 16 Extended = 28. Rezerve tipler (`interactive_widget`,
 * `simulation`, `audio_note`) KASITLI OLARAK bu listede YOKTUR — henüz
 * ratifiye edilmemişlerdir, kullanımları reddedilir (Block Types §3).
 *
 * `prerequisite` (Extended · Projection) listede YER ALIR çünkü ratifiye
 * bir tip kimliğidir; ancak asla materyalize edilmez (Block Types §5.15,
 * PRJ-01/02) — bu kısıt CHECK seviyesinde değil, servis/domain katmanında
 * uygulanır (Architecture §4.2: kayıt defteri yalnızca "ratifiye mi?"
 * denetler, materyalizasyon kuralını değil).
 *
 * `text` + `check` (pgEnum DEĞİL) — Architecture §3.2, §4.2: Governance
 * ratifiye ettikçe yeni tip eklenebilir (data + check-update migration,
 * asla enum alter değil).
 */
const RATIFIED_BLOCK_TYPES = [
  // Core (12) — Content Spec §8.3
  "definition",
  "concept",
  "explanation",
  "rule",
  "formula",
  "comparison",
  "example",
  "timeline",
  "map_reference",
  "procedure",
  "assessment",
  "summary",
  // Extended (16) — Block Types §3
  "reference",
  "table",
  "diagram",
  "decision_tree",
  "flow",
  "visual_note",
  "checklist",
  "worked_example",
  "strategy",
  "memory_technique",
  "tip",
  "quiz",
  "question_type",
  "prerequisite",
  "warning",
  "common_mistake",
] as const;

function blockTypeRatifiedCheck(column: AnyPgColumn) {
  // `sql.raw` kullanılır: `sql\`${value}\`` interpolasyonu bir bind
  // parametresi ($1, $2, ...) üretir, ancak CHECK ifadeleri DDL'dir ve
  // parametre kabul etmez — literal metin gerekir.
  const literalList = RATIFIED_BLOCK_TYPES.map((v) => `'${v}'`).join(", ");
  return check("block_type_ratified_check", sql`${column} in (${sql.raw(literalList)})`);
}

/**
 * Block — Content Spec §8; Block Types §3, §5; Technical Architecture §2.4, §3.3.
 *
 * Tip-özel zorunlu alanlar `block_version.body` içinde yaşar; ayrı bir
 * tipe-özel tablo KASITLI OLARAK yoktur (R2-06 — Content Spec §1.4 JSON
 * yapısını dondurulmuş belgelerin kapsamı dışında bırakır).
 *
 * `supports_ref` kendine-referanslıdır (aynı tabloya) — Drizzle'ın
 * desteklediği gecikmeli (lazy) self-reference deseniyle tanımlanır.
 */
export const block = pgTable(
  "block",
  {
    ...keOwnedColumns(),
    type: text("type").notNull(),
    plane: blockPlaneEnum("plane").notNull(),
    subject: keSubjectEnum("subject").notNull(),
    status: keStatusEnum("status").notNull(),
    scope: scopeColumn(),
    /** Türetilmiş işaretçi — gerçek kaynak `block_version` satırlarıdır (Architecture §3.4) */
    latestPublishedVersion: text("latest_published_version"),
    /** Binding field, graph edge DEĞİL (Block Types §5.1, §5.13) */
    supportsRef: uuid("supports_ref").references((): AnyPgColumn => block.id, { onDelete: "restrict" }),
  },
  (table) => [
    index("block_type_idx").on(table.type),
    index("block_status_idx").on(table.status),
    index("block_subject_status_idx").on(table.subject, table.status),
    blockTypeRatifiedCheck(table.type),
    check(
      "block_latest_published_version_format_check",
      sql`${table.latestPublishedVersion} IS NULL OR ${table.latestPublishedVersion} ~ '^[0-9]+\\.[0-9]+\\.[0-9]+$'`,
    ),
  ],
);

/**
 * Immutable — Content Spec §9.3, §19.2.
 *
 * Full Red Team Finding 7: `onDelete` önceden `cascade`ydi — `fact_node_version`
 * ile aynı tutarsızlık/risk (bkz. `fact-node.ts` aynı yorumu, ayrıntılı
 * gerekçe orada). `restrict` ile değiştirildi.
 *
 * P2-D (migration 0035) — `created_by`: bu SÜRÜMÜ oluşturan sunucu-türetilmiş
 * kimlik (Review Workflow §6.1/§19.1.1, Content Spec §17.3 dört-göz ilkesi
 * için). KASITLI OLARAK `unit_owner_id`/`domain_owner_id` DEĞİLDİR (onlar
 * sahiplik rolleridir, bir sürümün YAZARI değil) — bkz. `keOwnedColumns()`
 * ile bu tablonun KENDİ kolonları arasındaki fark: block'un sahibi
 * `block.unit_owner_id`de, versiyonun yazarı burada.
 *
 * NULLABLE, FK YOK — `review_record.reviewer_id`/`audit_log.actor_id`/
 * `concept_lifecycle_event.actor` ile AYNI, KE şeması genelinde zaten var
 * olan "actor referansı" deseni (kasıtlı olarak `auth.users`e FK verilmez —
 * bir kullanıcı hesabı silindiğinde içerik/denetim geçmişinin cascade
 * silinmesini/bloklanmasını istemeyiz). NULL = "bilinen bir yazar yok"
 * (yalnızca migration ÖNCESİ var olan tarihi satırlar için — 0035 geriye
 * dönük bir yazar UYDURMAZ, bkz. migration dosyası); YENİ yazımlar HER ZAMAN
 * gerçek, kimlik doğrulanmış bir kullanıcı ID'si taşımalıdır (servis
 * katmanı zorunlu kılar, DB seviyesinde NOT NULL DEĞİLDİR çünkü tarihi
 * satırlar için bu yapısal olarak imkansız olurdu).
 */
export const blockVersion = pgTable(
  "block_version",
  {
    blockId: uuid("block_id")
      .notNull()
      .references(() => block.id, { onDelete: "restrict" }),
    version: text("version").notNull(),
    /** Content Spec §1.4 — JSON yapısı dondurulmuş belgelerin kapsamı dışıdır, burada zorlanmaz */
    body: jsonb("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by"),
  },
  (table) => [
    unique("block_version_block_id_version_key").on(table.blockId, table.version),
    semanticVersionCheck("block_version_version_format_check", table.version),
  ],
);

export const blockLearningObjective = pgTable(
  "block_learning_objective",
  {
    blockId: uuid("block_id")
      .notNull()
      .references(() => block.id, { onDelete: "cascade" }),
    learningObjectiveId: uuid("learning_objective_id")
      .notNull()
      .references(() => learningObjective.id, { onDelete: "restrict" }),
  },
  (table) => [primaryKey({ columns: [table.blockId, table.learningObjectiveId] })],
);

export const blockConcept = pgTable(
  "block_concept",
  {
    blockId: uuid("block_id")
      .notNull()
      .references(() => block.id, { onDelete: "cascade" }),
    conceptId: uuid("concept_id")
      .notNull()
      .references(() => concept.id, { onDelete: "restrict" }),
  },
  (table) => [
    primaryKey({ columns: [table.blockId, table.conceptId] }),
    index("block_concept_concept_id_idx").on(table.conceptId),
  ],
);

export const blockFactRef = pgTable(
  "block_fact_ref",
  {
    blockId: uuid("block_id")
      .notNull()
      .references(() => block.id, { onDelete: "cascade" }),
    factNodeId: uuid("fact_node_id")
      .notNull()
      .references(() => factNode.id, { onDelete: "restrict" }),
    /** Fact ref'ler varsayılan olarak PINNED'dir (`M-07`, Content Spec §9.4) */
    resolutionMode: resolutionModeEnum("resolution_mode").notNull().default("pinned"),
  },
  (table) => [
    primaryKey({ columns: [table.blockId, table.factNodeId] }),
    index("block_fact_ref_fact_node_id_idx").on(table.factNodeId),
  ],
);
