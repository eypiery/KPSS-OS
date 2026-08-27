/**
 * @fileoverview @kpss/curriculum — canonical, cross-service curriculum identity.
 *
 * Owns stable STRING KEYS for the KPSS-OS subject/topic taxonomy (6 subjects,
 * 104 topics). This is the identity other services persist and exchange — never
 * a per-database UUID. Data is a deterministic projection of the single authored
 * source `docs/master-program/KPSS_OS_topics_v1_0.json` (see scripts/generate-curriculum.ts).
 */

import { CANONICAL_SUBJECTS, CANONICAL_TOPICS } from "./data/curriculum-data.js";
import type { CanonicalSubject, CanonicalTopic } from "./types.js";

export type { CanonicalSubject, CanonicalTopic, SubjectCategory } from "./types.js";
export {
  CANONICAL_SUBJECTS,
  CANONICAL_TOPICS,
  CURRICULUM_SOURCE,
  CURRICULUM_VERSION,
} from "./data/curriculum-data.js";

export const CANONICAL_SUBJECT_KEYS: readonly string[] = CANONICAL_SUBJECTS.map((s) => s.key);

const subjectByKey = new Map(CANONICAL_SUBJECTS.map((s) => [s.key, s]));
const subjectKeyByName = new Map(CANONICAL_SUBJECTS.map((s) => [s.name, s.key]));
const topicByComposite = new Map(CANONICAL_TOPICS.map((t) => [`${t.subjectKey}::${t.key}`, t]));

export function getSubjectByKey(subjectKey: string): CanonicalSubject | null {
  return subjectByKey.get(subjectKey) ?? null;
}

export function getSubjectByName(name: string): CanonicalSubject | null {
  const key = subjectKeyByName.get(name);
  return key ? (subjectByKey.get(key) ?? null) : null;
}

/**
 * Resolve a canonical subject name ("Türkçe") — or an already-canonical key
 * ("turkce") — to its stable key. Returns null when the input is not a
 * canonical subject.
 */
export function resolveSubjectKey(nameOrKey: string): string | null {
  if (subjectByKey.has(nameOrKey)) return nameOrKey;
  return subjectKeyByName.get(nameOrKey) ?? null;
}

export function getTopic(subjectKey: string, topicKey: string): CanonicalTopic | null {
  return topicByComposite.get(`${subjectKey}::${topicKey}`) ?? null;
}

export function hasTopic(subjectKey: string, topicKey: string): boolean {
  return topicByComposite.has(`${subjectKey}::${topicKey}`);
}

export function getTopicsForSubject(subjectKey: string): CanonicalTopic[] {
  return CANONICAL_TOPICS.filter((t) => t.subjectKey === subjectKey);
}
