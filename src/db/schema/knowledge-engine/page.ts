import { sql } from "drizzle-orm";
import { check, pgTable, primaryKey, smallint, text, uuid } from "drizzle-orm/pg-core";
import { keOwnedColumns, scopeColumn, semanticVersionCheck } from "./common";
import { keStatusEnum, resolutionModeEnum } from "./enums";
import { block } from "./block";
import { learningObjective } from "./learning-objective";

/** Page — Content Spec §10; Technical Architecture §2.5, §3.3. Sürümü yoktur (yalnızca durum taşır). */
export const page = pgTable("page", {
  ...keOwnedColumns(),
  status: keStatusEnum("status").notNull(),
  scope: scopeColumn(),
});

export const pageLearningObjective = pgTable(
  "page_learning_objective",
  {
    pageId: uuid("page_id")
      .notNull()
      .references(() => page.id, { onDelete: "cascade" }),
    learningObjectiveId: uuid("learning_objective_id")
      .notNull()
      .references(() => learningObjective.id, { onDelete: "restrict" }),
  },
  (table) => [primaryKey({ columns: [table.pageId, table.learningObjectiveId] })],
);

/**
 * Sıralı kompozisyon — Content Spec §10.3. PK, belgede verilen
 * `unique(page_id, position)` kısıtının kendisidir (ayrı bir sentetik id
 * icat edilmez — "Key columns" hücresinde `id` yoktur).
 *
 * Full Red Team Finding 14: önceden AYRICA bir `unique(page_id, position)`
 * kısıtı da tanımlıydı — ama `primaryKey({ columns: [pageId, position] })`
 * zaten bu ÇİFT üzerinde bir unique index'i (PK'nın kendisi) örtük olarak
 * sağlar. İkisi de AYNI kolon çiftinde, gereksiz ikinci bir unique index
 * (depolama + yazım-zamanı bakım maliyeti, sıfır ek doğruluk kazancı)
 * yaratıyordu. Kaldırıldı — hiçbir uygulama kodu bu kısıtı ADIYLA
 * referans almıyor (grep ile doğrulandı).
 */
export const pageBlock = pgTable(
  "page_block",
  {
    pageId: uuid("page_id")
      .notNull()
      .references(() => page.id, { onDelete: "cascade" }),
    blockId: uuid("block_id")
      .notNull()
      .references(() => block.id, { onDelete: "restrict" }),
    blockVersion: text("block_version").notNull(),
    position: smallint("position").notNull(),
    resolutionMode: resolutionModeEnum("resolution_mode").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.pageId, table.position] }),
    semanticVersionCheck("page_block_block_version_format_check", table.blockVersion),
    check("page_block_position_check", sql`${table.position} >= 0`),
  ],
);

/**
 * Control Plane kompozisyonu — Block Types §5.10 (Meta-Content Plane),
 * QIZ-01/02/03. `quiz_block_id` quiz'in KENDİ kompozisyon listesidir
 * (CASCADE); `assessment_block_id` başka bir bloğa çapraz referanstır
 * (RESTRICT, asla yayınlanmış içeriği sessizce kaybettirmez).
 */
export const quizAssessment = pgTable(
  "quiz_assessment",
  {
    quizBlockId: uuid("quiz_block_id")
      .notNull()
      .references(() => block.id, { onDelete: "cascade" }),
    assessmentBlockId: uuid("assessment_block_id")
      .notNull()
      .references(() => block.id, { onDelete: "restrict" }),
    position: smallint("position").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.quizBlockId, table.assessmentBlockId] }),
    check("quiz_assessment_position_check", sql`${table.position} >= 0`),
  ],
);
