/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N", T9, C12, C13, D-W7-16) — the PURE half of the topic → concept mapping
 * worksheet: the 104 rows of the pinned CurriculumVersion v1 (subject, key, name, derived `curriculum_topic_id`) with
 * EMPTY disposition / concept columns for the human mapping exercise (`W7-HUM-TOPIC-CONCEPT-MAPPING`), the KE concept
 * inventory beside it, and the CSV formatting.
 *
 * Nothing is pre-filled and nothing is matched: no topic name is ever compared with a concept name, and no disposition
 * or concept id is ever proposed. A topic whose subject has no KE subject (the 6 `guncel` topics: the KE subject enum
 * excludes it, C13) is flagged `KE_SUBJECT_MISSING`.
 *
 * `curriculum_topic_id` is the Curriculum Registry's deterministic id (`CurriculumIdentity.topicId(version, subjectKey,
 * topicKey)` on the Spring side): the Java `java.util.UUID` name-based factory over the registry's identity path, here
 * through the KE module's byte-exact port `keNameUuidFromBytes`. `w7-topic-concept-worksheet.test.ts` pins sampled ids
 * against values produced by the Java class itself. The KE inventory is read (read-only) by
 * `scripts/learning/lib/ke-concept-inventory-sql.ts`; no SQL lives here.
 */

import { keNameUuidFromBytes } from "../../knowledge-engine/content-hash";

/** The Curriculum Registry identity namespace (`CurriculumIdentity.NAMESPACE`). */
export const CURRICULUM_REGISTRY_IDENTITY_NAMESPACE = "kpss-os:curriculum-registry:v1";
export const KE_SUBJECT_MISSING = "KE_SUBJECT_MISSING";

/** `CurriculumIdentity.topicId(curriculumVersionMarker, subjectKey, topicKey)`. */
export function curriculumTopicId(curriculumVersionMarker: string, subjectKey: string, topicKey: string): string {
  for (const [value, name] of [[curriculumVersionMarker, "curriculumVersionMarker"], [subjectKey, "subjectKey"], [topicKey, "topicKey"]] as const) {
    if (!value || !value.trim()) throw new Error(`${name} must not be blank`);
  }
  return keNameUuidFromBytes(
    `${CURRICULUM_REGISTRY_IDENTITY_NAMESPACE}:version:${curriculumVersionMarker}:subject:${subjectKey}:topic:${topicKey}`,
  );
}

export interface WorksheetTopicInput {
  readonly subjectKey: string;
  readonly key: string;
  readonly name: string;
}

export interface TopicConceptWorksheetRow {
  readonly subjectKey: string;
  readonly topicKey: string;
  readonly topicName: string;
  readonly curriculumTopicId: string;
  /** `KE_SUBJECT_MISSING` or empty. */
  readonly flag: string;
  /** Always empty: filled by the human reviewer (`mapped` / `needs_concept`). */
  readonly disposition: "";
  /** Always empty: filled by the human reviewer (space-separated KE concept ids). */
  readonly conceptIds: "";
}

export interface KeConceptInventoryRow {
  readonly conceptId: string;
  readonly keSubject: string;
  readonly canonicalName: string;
  readonly lifecycleStatus: string;
  readonly redirectToConceptId: string | null;
}

/**
 * Builds the worksheet: one row per topic in the curriculum's order, ids derived, flags from the KE subject list, every
 * disposition / concept cell empty. Refuses a duplicate `(subjectKey, topicKey)`.
 */
export function buildTopicConceptWorksheet(
  topics: readonly WorksheetTopicInput[],
  curriculumVersionMarker: string,
  keSubjects: readonly string[],
): TopicConceptWorksheetRow[] {
  const ke = new Set(keSubjects);
  const seen = new Set<string>();
  return topics.map((t) => {
    const composite = `${t.subjectKey}::${t.key}`;
    if (seen.has(composite)) throw new Error(`duplicate topic ${composite}`);
    seen.add(composite);
    return {
      subjectKey: t.subjectKey,
      topicKey: t.key,
      topicName: t.name,
      curriculumTopicId: curriculumTopicId(curriculumVersionMarker, t.subjectKey, t.key),
      flag: ke.has(t.subjectKey) ? "" : KE_SUBJECT_MISSING,
      disposition: "",
      conceptIds: "",
    };
  });
}

function csvCell(value: string | number | null): string {
  const s = value === null ? "" : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csv(header: readonly string[], rows: ReadonlyArray<ReadonlyArray<string | number | null>>): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export const WORKSHEET_HEADER = [
  "subject_key", "topic_key", "topic_name", "curriculum_topic_id", "flag", "disposition", "concept_ids",
] as const;
export const INVENTORY_HEADER = ["concept_id", "ke_subject", "canonical_name", "lifecycle_status", "redirect_to_concept_id"] as const;

/** RFC 4180 CSV (CRLF) of the worksheet. */
export function formatWorksheetCsv(rows: readonly TopicConceptWorksheetRow[]): string {
  return csv(WORKSHEET_HEADER, rows.map((r) => [r.subjectKey, r.topicKey, r.topicName, r.curriculumTopicId, r.flag, r.disposition, r.conceptIds]));
}

/** RFC 4180 CSV (CRLF) of the KE concept inventory, as read (no filtering, no matching). */
export function formatInventoryCsv(rows: readonly KeConceptInventoryRow[]): string {
  return csv(INVENTORY_HEADER, rows.map((r) => [r.conceptId, r.keSubject, r.canonicalName, r.lifecycleStatus, r.redirectToConceptId]));
}

/** The run summary printed to stdout (counts only). */
export function summarizeWorksheet(rows: readonly TopicConceptWorksheetRow[], inventory: readonly KeConceptInventoryRow[], keSubjects: readonly string[]) {
  const conceptsBySubject: Record<string, number> = {};
  for (const c of inventory) conceptsBySubject[c.keSubject] = (conceptsBySubject[c.keSubject] ?? 0) + 1;
  return {
    worksheet: "w7-topic-concept-worksheet",
    topics: rows.length,
    flaggedKeSubjectMissing: rows.filter((r) => r.flag === KE_SUBJECT_MISSING).length,
    prefilled: rows.filter((r) => r.disposition !== "" || r.conceptIds !== "").length,
    keSubjects: [...keSubjects],
    keConcepts: inventory.length,
    keConceptsBySubject: conceptsBySubject,
    keConceptsRedirected: inventory.filter((c) => c.redirectToConceptId !== null).length,
    mappingExercise: "W7-HUM-TOPIC-CONCEPT-MAPPING (human; nothing pre-filled, no string matching)",
  };
}
