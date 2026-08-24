import { and, eq } from "drizzle-orm";
import { glossaryEntry } from "@/db/schema";
import { ConceptId, GlossaryEntryId } from "@/domain/knowledge-engine/shared/ids";
import type { GlossaryEntry } from "@/domain/knowledge-engine/shared/entities";
import type { KeSubject } from "@/domain/knowledge-engine/shared/enums";
import type { GlossaryRepository } from "../glossary.repository";
import type { KeTransaction } from "../transaction";
import { resolveExecutor } from "./executor";

type GlossaryEntryRow = typeof glossaryEntry.$inferSelect;

function toDomain(row: GlossaryEntryRow): GlossaryEntry {
  return {
    id: GlossaryEntryId(row.id),
    surfaceTerm: row.surfaceTerm,
    conceptRef: ConceptId(row.conceptRef),
    role: row.role,
    scope: row.scope,
    subjectContext: row.subjectContext,
  };
}

/**
 * `DrizzleGlossaryRepository` — `GlossaryRepository`in (Sprint 0, frozen)
 * Drizzle/PostgreSQL gerçeklemesi. O(1) sözcüksel çözümleme dışında
 * hiçbir arama/benzerlik mantığı taşımaz (Glossary §9).
 */
export class DrizzleGlossaryRepository implements GlossaryRepository {
  /** `glossary_entry_surface_term_scope_subject_context_key` tekil indeksi üzerinden O(1) çözümleme (Glossary §5.1, §10.1.2). */
  async resolve(
    surfaceTerm: string,
    scope: string,
    subjectContext: KeSubject,
    tx?: KeTransaction,
  ): Promise<GlossaryEntry | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(glossaryEntry)
      .where(
        and(
          eq(glossaryEntry.surfaceTerm, surfaceTerm),
          eq(glossaryEntry.scope, scope),
          eq(glossaryEntry.subjectContext, subjectContext),
        ),
      )
      .limit(1);
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async listByConceptId(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly GlossaryEntry[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(glossaryEntry).where(eq(glossaryEntry.conceptRef, conceptId));
    return rows.map(toDomain);
  }

  async insert(entry: GlossaryEntry, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(glossaryEntry).values({
      id: entry.id,
      surfaceTerm: entry.surfaceTerm,
      conceptRef: entry.conceptRef,
      role: entry.role,
      scope: entry.scope,
      subjectContext: entry.subjectContext,
    });
  }

  /** P2-E (Concept Merge) — bkz. arayüz doc'u. */
  async repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor
      .update(glossaryEntry)
      .set({ conceptRef: winningConceptId })
      .where(eq(glossaryEntry.conceptRef, losingConceptId));
  }
}
