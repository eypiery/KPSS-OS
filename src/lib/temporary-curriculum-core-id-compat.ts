import "server-only";
import { CANONICAL_SUBJECTS } from "@kpss/curriculum";
import { withRlsReadDb } from "@/db/rls-client";
import { subjects } from "@/db/schema";

/**
 * @fileoverview TEMPORARY (PLANNER-CUTOVER-A) — canonical subjectKey -> Core global
 * `subjects.id` UUID.
 *
 * A few *legacy* Progress-side consumers still key off the Core global subject
 * UUID (the /gunluk Quick Log subject dropdown, and daily-goal matching against
 * `study_sessions.subject_id`). Planner now returns canonical string keys, so
 * this seam bridges the gap until those consumers move to keys.
 *
 * Rules: server-only, read-only. The canonical key remains the architectural
 * authority — this never reverses that direction. The Planner API never imports
 * this and the Planner DB never stores its result. Consumers are documented
 * below and MUST NOT grow beyond them. Removed under CURRICULUM-IDENTITY-NORMALIZE-A.
 *
 * Consumers: src/app/(app)/gunluk/data.ts ONLY.
 */

let cachedMap: Map<string, string> | null = null;

async function loadMap(userId: string): Promise<Map<string, string>> {
  if (cachedMap) return cachedMap;
  const rows = await withRlsReadDb(userId, (tx) =>
    tx.select({ id: subjects.id, name: subjects.name }).from(subjects),
  );
  const idByName = new Map(rows.map((r) => [r.name, r.id]));
  const map = new Map<string, string>();
  for (const s of CANONICAL_SUBJECTS) {
    const id = idByName.get(s.name);
    if (id) map.set(s.key, id);
  }
  // subjects is a seed-once global catalog; safe to memoise for the process.
  if (map.size === CANONICAL_SUBJECTS.length) cachedMap = map;
  return map;
}

export async function resolveCoreSubjectId(
  userId: string,
  subjectKey: string | null | undefined,
): Promise<string | null> {
  if (!subjectKey) return null;
  const map = await loadMap(userId);
  return map.get(subjectKey) ?? null;
}

export async function resolveCoreSubjectIds(
  userId: string,
  subjectKeys: readonly (string | null | undefined)[],
): Promise<Map<string, string>> {
  const map = await loadMap(userId);
  const out = new Map<string, string>();
  for (const k of subjectKeys) {
    if (k && map.has(k)) out.set(k, map.get(k)!);
  }
  return out;
}
