import { index, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { keOwnedColumns } from "./common";
import { conceptLifecycleOpEnum, keStatusEnum, keSubjectEnum } from "./enums";

/**
 * Concept Registry — Content Spec §7, §7.5; Technical Architecture §2.2, §3.3.
 *
 * `scope` KASITLI OLARAK yoktur — Concept lokal-bağımsızdır (§21.4, R2-01).
 */
export const concept = pgTable(
  "concept",
  {
    ...keOwnedColumns(),
    canonicalName: text("canonical_name").notNull(),
    /** En fazla 2 cümle (Content Spec §7.3) — cümle sayımı denetimi domain/validation katmanının işidir, DB seviyesinde denetlenmez */
    shortDefinition: text("short_definition").notNull(),
    subject: keSubjectEnum("subject").notNull(),
    lifecycleStatus: keStatusEnum("lifecycle_status").notNull(),
  },
  (table) => [unique("concept_canonical_name_subject_key").on(table.canonicalName, table.subject)],
);

/**
 * `alias ≠ canonical` (§7.5 A6) tablolar-arası bir kısıttır; Postgres CHECK
 * tek tabloyla sınırlıdır, bu yüzden domain/validation katmanında denetlenir
 * (Architecture §3.4 ile aynı ilke: yapısal olarak garanti edilemeyen kural
 * → validation gate, kolon kısıtı değil).
 *
 * Tekillik kısıtı `unique(concept_id, alias)`'tir (B-4 çözümü, Technical
 * Architecture §3.3 `concept_alias` satırı güncellemesi). `concept_alias`
 * yalnızca `concept_id`'ye bağlı kapsamsız (unscoped) "registry search
 * alias"tır; alan-kapsamlı (subject-scoped) yüzey-form tekilliği
 * `glossary_entry`'de (`unique(surface_term, scope, subject_context)`)
 * yaşar. `subject` bu tabloda KASITLI OLARAK yoktur — `concept.subject`'in
 * çoğaltılması (drift) SSoT ilkesine aykırı olurdu (`alias ≠ canonical`
 * denetimi için bkz. yukarıdaki not).
 */
export const conceptAlias = pgTable(
  "concept_alias",
  {
    conceptId: uuid("concept_id")
      .notNull()
      .references(() => concept.id, { onDelete: "cascade" }),
    alias: text("alias").notNull(),
  },
  (table) => [unique("concept_alias_concept_id_alias_key").on(table.conceptId, table.alias)],
);

/** Append-only — Content Spec §7.5, §13.2 */
export const conceptLifecycleEvent = pgTable(
  "concept_lifecycle_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conceptId: uuid("concept_id")
      .notNull()
      .references(() => concept.id, { onDelete: "restrict" }),
    op: conceptLifecycleOpEnum("op").notNull(),
    payload: jsonb("payload").notNull(),
    actor: uuid("actor").notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("concept_lifecycle_event_concept_id_idx").on(table.conceptId)],
);

/**
 * Tek sıçrama derinliğinde, döngüsüz (`M-09`) — döngüsüzlük/tek-sıçrama
 * denetimi domain katmanında yapılır (Architecture §3.4: "The graph shape
 * cannot be guaranteed by a single-row FK, so it is a validation gate, not
 * a column constraint").
 */
export const conceptRedirect = pgTable("concept_redirect", {
  fromConceptId: uuid("from_concept_id")
    .primaryKey()
    .references(() => concept.id, { onDelete: "restrict" }),
  toConceptId: uuid("to_concept_id")
    .notNull()
    .references(() => concept.id, { onDelete: "restrict" }),
});
