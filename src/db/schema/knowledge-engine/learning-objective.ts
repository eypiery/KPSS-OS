import { pgTable, text, uuid } from "drizzle-orm/pg-core";
import { keOwnedColumns } from "./common";
import { concept } from "./concept";

/**
 * Learning Objective — Content Spec §5; Technical Architecture §2.6, §3.3.
 *
 * Sahiplik: Architecture §3.1 genel kuralı, sahiplenilen içerik
 * agregatlarını "Fact Node, Concept, Block, Page, Learning Objective"
 * olarak beşli sayar; bu tablo o beşliden biridir, dolayısıyla
 * `keOwnedColumns()` uygulanır (§3.3'ün bu satır için "Key columns"
 * hücresi owner kolonlarını ayrıca yazmaz, ama §3.1'in genel kuralı
 * bunu zaten kapsar — bkz. teslim raporu §3 mimari kararlar).
 *
 * `action_verb` için "check verb ∉ banned set (`P-06`)" DB CHECK olarak
 * UYGULANMAMIŞTIR: yasaklı fiil kümesi (Content Spec §5.3) kural
 * İÇERİĞİdir ve Architecture §15 bunu `domain/knowledge-engine/
 * bloom-verb.ts`e (gelecek bir sprint) atar; bunu burada SQL check'e
 * gömmek kural içeriğini şema katmanına çoğaltır (Validation "Zero New
 * Rules" ilkesiyle çelişir). P-06 denetimi Validation Engine'e aittir.
 */
export const learningObjective = pgTable("learning_objective", {
  ...keOwnedColumns(),
  actionVerb: text("action_verb").notNull(),
  conceptId: uuid("concept_id")
    .notNull()
    .references(() => concept.id, { onDelete: "restrict" }),
  /** Opsiyonel (Content Spec §5.2) */
  condition: text("condition"),
  criterion: text("criterion").notNull(),
});
