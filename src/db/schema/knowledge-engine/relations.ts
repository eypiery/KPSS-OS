import { relations } from "drizzle-orm";
import { concept, conceptAlias, conceptLifecycleEvent, conceptRedirect } from "./concept";
import { glossaryEntry } from "./glossary";
import { factNode, factNodeVersion } from "./fact-node";
import {
  block,
  blockConcept,
  blockFactRef,
  blockLearningObjective,
  blockVersion,
} from "./block";
import { learningObjective } from "./learning-objective";
import { page, pageBlock, pageLearningObjective, quizAssessment } from "./page";
import { derivedSource } from "./derived";
import { validationRule } from "./validation";
import { rfc, adr, exceptionRecord, overrideRecord, auditLog } from "./governance";

/**
 * Drizzle `relations()` tanımları — yalnızca zaten var olan FK'ların
 * ilişkisel sorgu (relational query) API'si için JS-seviyesi
 * yansımasıdır; yeni bir kısıt/kolon/DDL üretmez. `edge.from_id/to_id`,
 * `stale_dependency_queue.ref_source/target`, `validation_result.entity_ref`,
 * `review_record.content_ref` gibi polimorfik (FK'sız) referanslar için
 * kasıtlı olarak relation tanımlanmamıştır — Drizzle relations tek bir
 * hedef tabloya bağlanmayı gerektirir, polimorfik referansı ifade edemez.
 */

export const conceptRelations = relations(concept, ({ many }) => ({
  aliases: many(conceptAlias),
  lifecycleEvents: many(conceptLifecycleEvent),
  outgoingRedirect: many(conceptRedirect, { relationName: "conceptRedirectFrom" }),
  incomingRedirects: many(conceptRedirect, { relationName: "conceptRedirectTo" }),
  glossaryEntries: many(glossaryEntry),
  factNodes: many(factNode),
  learningObjectives: many(learningObjective),
  blockConcepts: many(blockConcept),
}));

export const conceptAliasRelations = relations(conceptAlias, ({ one }) => ({
  concept: one(concept, { fields: [conceptAlias.conceptId], references: [concept.id] }),
}));

export const conceptLifecycleEventRelations = relations(conceptLifecycleEvent, ({ one }) => ({
  concept: one(concept, { fields: [conceptLifecycleEvent.conceptId], references: [concept.id] }),
}));

export const conceptRedirectRelations = relations(conceptRedirect, ({ one }) => ({
  fromConcept: one(concept, {
    fields: [conceptRedirect.fromConceptId],
    references: [concept.id],
    relationName: "conceptRedirectFrom",
  }),
  toConcept: one(concept, {
    fields: [conceptRedirect.toConceptId],
    references: [concept.id],
    relationName: "conceptRedirectTo",
  }),
}));

export const glossaryEntryRelations = relations(glossaryEntry, ({ one }) => ({
  concept: one(concept, { fields: [glossaryEntry.conceptRef], references: [concept.id] }),
}));

export const factNodeRelations = relations(factNode, ({ one, many }) => ({
  concept: one(concept, { fields: [factNode.conceptId], references: [concept.id] }),
  versions: many(factNodeVersion),
  blockRefs: many(blockFactRef),
}));

export const factNodeVersionRelations = relations(factNodeVersion, ({ one }) => ({
  factNode: one(factNode, { fields: [factNodeVersion.factNodeId], references: [factNode.id] }),
}));

export const blockRelations = relations(block, ({ one, many }) => ({
  supportsRefBlock: one(block, {
    fields: [block.supportsRef],
    references: [block.id],
    relationName: "blockSupportsRef",
  }),
  supportedByBlocks: many(block, { relationName: "blockSupportsRef" }),
  versions: many(blockVersion),
  learningObjectives: many(blockLearningObjective),
  concepts: many(blockConcept),
  factRefs: many(blockFactRef),
  pageAppearances: many(pageBlock),
  quizAssessmentSlots: many(quizAssessment, { relationName: "quizAssessmentQuiz" }),
  usedAsAssessmentIn: many(quizAssessment, { relationName: "quizAssessmentAssessment" }),
  derivedFrom: many(derivedSource, { relationName: "derivedSourceDerived" }),
  derivesInto: many(derivedSource, { relationName: "derivedSourceOrigin" }),
}));

export const blockVersionRelations = relations(blockVersion, ({ one }) => ({
  block: one(block, { fields: [blockVersion.blockId], references: [block.id] }),
}));

export const blockLearningObjectiveRelations = relations(blockLearningObjective, ({ one }) => ({
  block: one(block, { fields: [blockLearningObjective.blockId], references: [block.id] }),
  learningObjective: one(learningObjective, {
    fields: [blockLearningObjective.learningObjectiveId],
    references: [learningObjective.id],
  }),
}));

export const blockConceptRelations = relations(blockConcept, ({ one }) => ({
  block: one(block, { fields: [blockConcept.blockId], references: [block.id] }),
  concept: one(concept, { fields: [blockConcept.conceptId], references: [concept.id] }),
}));

export const blockFactRefRelations = relations(blockFactRef, ({ one }) => ({
  block: one(block, { fields: [blockFactRef.blockId], references: [block.id] }),
  factNode: one(factNode, { fields: [blockFactRef.factNodeId], references: [factNode.id] }),
}));

export const learningObjectiveRelations = relations(learningObjective, ({ one, many }) => ({
  concept: one(concept, { fields: [learningObjective.conceptId], references: [concept.id] }),
  blockLinks: many(blockLearningObjective),
  pageLinks: many(pageLearningObjective),
}));

export const pageRelations = relations(page, ({ many }) => ({
  learningObjectives: many(pageLearningObjective),
  blocks: many(pageBlock),
}));

export const pageLearningObjectiveRelations = relations(pageLearningObjective, ({ one }) => ({
  page: one(page, { fields: [pageLearningObjective.pageId], references: [page.id] }),
  learningObjective: one(learningObjective, {
    fields: [pageLearningObjective.learningObjectiveId],
    references: [learningObjective.id],
  }),
}));

export const pageBlockRelations = relations(pageBlock, ({ one }) => ({
  page: one(page, { fields: [pageBlock.pageId], references: [page.id] }),
  block: one(block, { fields: [pageBlock.blockId], references: [block.id] }),
}));

export const quizAssessmentRelations = relations(quizAssessment, ({ one }) => ({
  quizBlock: one(block, {
    fields: [quizAssessment.quizBlockId],
    references: [block.id],
    relationName: "quizAssessmentQuiz",
  }),
  assessmentBlock: one(block, {
    fields: [quizAssessment.assessmentBlockId],
    references: [block.id],
    relationName: "quizAssessmentAssessment",
  }),
}));

export const derivedSourceRelations = relations(derivedSource, ({ one }) => ({
  derivedBlock: one(block, {
    fields: [derivedSource.derivedBlockId],
    references: [block.id],
    relationName: "derivedSourceDerived",
  }),
  sourceBlock: one(block, {
    fields: [derivedSource.sourceBlockId],
    references: [block.id],
    relationName: "derivedSourceOrigin",
  }),
}));

export const validationRuleRelations = relations(validationRule, ({ many }) => ({
  exceptions: many(exceptionRecord),
  overrides: many(overrideRecord),
  auditEntries: many(auditLog),
}));

export const rfcRelations = relations(rfc, ({ many }) => ({
  adrs: many(adr),
}));

export const adrRelations = relations(adr, ({ one }) => ({
  rfc: one(rfc, { fields: [adr.rfcId], references: [rfc.id] }),
}));

export const exceptionRecordRelations = relations(exceptionRecord, ({ one }) => ({
  validationRule: one(validationRule, { fields: [exceptionRecord.rule], references: [validationRule.valId] }),
}));

export const overrideRecordRelations = relations(overrideRecord, ({ one }) => ({
  validationRule: one(validationRule, { fields: [overrideRecord.rule], references: [validationRule.valId] }),
}));

export const auditLogRelations = relations(auditLog, ({ one }) => ({
  validationRule: one(validationRule, { fields: [auditLog.ruleRef], references: [validationRule.valId] }),
}));
