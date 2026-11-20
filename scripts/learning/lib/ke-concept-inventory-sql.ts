/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N") — EVERY SQL statement of the READ-ONLY Knowledge Engine concept inventory read
 * from the Core database for the topic → concept mapping worksheet.
 *
 * Outside the scanned runtime roots (D-W7-28). One `REPEATABLE READ READ ONLY` transaction: the KE subject enum labels
 * (`ke_subject`, `src/db/migrations/0009_knowledge_engine_schema.sql`) and every concept with its redirect target, in a
 * stable order. No row is filtered, matched or ranked.
 */

import type { Sql } from "postgres";
import type { KeConceptInventoryRow } from "../../../src/lib/migration/learning/topic-concept-worksheet";
import { openCensusDb, withReadOnlySnapshot } from "./topic-reference-census-sql";

/** Opens the Core database for the inventory read: local only unless the explicit read-only operator flag is given. */
export function openCoreInventoryDb(url: string | undefined, allowNonLocalReadOnly: boolean): Sql {
  return openCensusDb(url, allowNonLocalReadOnly, "--core-db-url");
}

export interface KeConceptInventory {
  readonly keSubjects: string[];
  readonly concepts: KeConceptInventoryRow[];
}

export async function readKeConceptInventory(sql: Sql): Promise<KeConceptInventory> {
  return withReadOnlySnapshot(sql, async (tx) => {
    const subjects = await tx<{ subject: string }[]>`
      SELECT e.enumlabel::text AS subject
      FROM pg_enum e
      WHERE e.enumtypid = to_regtype('ke_subject')
      ORDER BY e.enumsortorder
    `;
    if (subjects.length === 0) throw new Error("KE inventory: the ke_subject enum is absent (not a Core database with the KE schema)");
    const concepts = await tx<{ concept_id: string; ke_subject: string; canonical_name: string; lifecycle_status: string; redirect_to: string | null }[]>`
      SELECT c.id::text AS concept_id,
             c.subject::text AS ke_subject,
             c.canonical_name,
             c.lifecycle_status::text AS lifecycle_status,
             r.to_concept_id::text AS redirect_to
      FROM concept c
      LEFT JOIN concept_redirect r ON r.from_concept_id = c.id
      ORDER BY c.subject::text, c.canonical_name, c.id
    `;
    return {
      keSubjects: subjects.map((s) => s.subject),
      concepts: concepts.map((c) => ({
        conceptId: c.concept_id,
        keSubject: c.ke_subject,
        canonicalName: c.canonical_name,
        lifecycleStatus: c.lifecycle_status,
        redirectToConceptId: c.redirect_to,
      })),
    };
  });
}
