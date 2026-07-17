import { pgEnum, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { concept } from "./concept";
import { keSubjectEnum } from "./enums";
import { scopeColumn } from "./common";

/**
 * Terminology (Lexical Index) — Glossary §4, §10; Technical Architecture §2.3.
 *
 * "Names, not meanings." Yalnızca `(surface_term, scope, subject_context)
 * → concept_id` çözümlemesi için O(1) arama tablosu; anlam/tanım/ilişki
 * taşımaz (Glossary §4.2, §4.3).
 *
 * `glossary_entry_role`, Architecture §3.2'nin dokuz satırlık tablosunda
 * ayrı bir satır olarak yer almaz; ancak §2.3 "role ∈ {canonical, alias}"
 * ifadesiyle ve Sprint 0'da dondurulmuş `GlossaryEntry.role` TS birleşim
 * tipiyle ("canonical" | "alias") birebir tutarlıdır.
 */
export const glossaryEntryRoleEnum = pgEnum("glossary_entry_role", ["canonical", "alias"]);

export const glossaryEntry = pgTable(
  "glossary_entry",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    surfaceTerm: text("surface_term").notNull(),
    conceptRef: uuid("concept_ref")
      .notNull()
      .references(() => concept.id, { onDelete: "restrict" }),
    role: glossaryEntryRoleEnum("role").notNull(),
    scope: scopeColumn(),
    subjectContext: keSubjectEnum("subject_context").notNull(),
  },
  (table) => [
    unique("glossary_entry_surface_term_scope_subject_context_key").on(
      table.surfaceTerm,
      table.scope,
      table.subjectContext,
    ),
  ],
);
