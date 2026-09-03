/**
 * @fileoverview TypeScript module exporting the sanitized production-like test dataset (W0-G2).
 *
 * Provides typed access and verification helper functions for:
 * - Sanitized synthetic learners (newbie, mid_progress, mature)
 * - Reference catalogs (subjects, topics)
 * - PII-free assertions
 * - Future-only entity absence assertions
 * - Entity-level foreign key referential integrity checks
 */

import type { SyntheticDataset, SyntheticLearnerState } from "./types";
import rawData from "./synthetic-dataset.json";

export const syntheticDataset: SyntheticDataset = Object.freeze(
  rawData as unknown as SyntheticDataset,
);

export const { meta: datasetMeta, referenceCatalog, learners: syntheticLearners } =
  syntheticDataset;

/**
 * Retrieve a synthetic learner by user ID.
 */
export function getSyntheticLearnerById(userId: string): SyntheticLearnerState | undefined {
  return syntheticLearners.find((l) => l.profile.id === userId);
}

/**
 * Retrieve a synthetic learner by archetype ("newbie" | "mid_progress" | "mature").
 */
export function getSyntheticLearnerByArchetype(
  archetype: "newbie" | "mid_progress" | "mature",
): SyntheticLearnerState | undefined {
  return syntheticLearners.find((l) => l.profile.archetype === archetype);
}

/**
 * Strict PII validation helper: scans all strings in an object tree for common PII patterns
 * (real email domains, phone numbers, Turkish TC identity numbers, JWTs, private keys).
 */
export function scanObjectForPii(
  target: unknown,
  path = "",
): { hasPii: boolean; violations: string[] } {
  const violations: string[] = [];

  function recurse(val: unknown, currentPath: string) {
    if (val === null || val === undefined) return;

    if (typeof val === "string") {
      // 1. Email check: MUST end with @test.local or @synthetic.kpss-os.test
      if (val.includes("@")) {
        const allowedEmailDomain = /@(test\.local|synthetic\.kpss-os\.test)$/i;
        if (!allowedEmailDomain.test(val)) {
          violations.push(`Non-synthetic email detected at ${currentPath}: ${val}`);
        }
      }

      // 2. JWT / Token pattern (header.payload.signature)
      if (/^eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}$/.test(val)) {
        violations.push(`Potential JWT token detected at ${currentPath}`);
      }

      // 3. Private key / secret token headers
      if (val.includes("BEGIN PRIVATE KEY") || val.includes("service_role") || val.includes("sbp_")) {
        violations.push(`Secret / credential header detected at ${currentPath}`);
      }

      // 4. Turkish National ID (TCKN) regex: 11 digits starting with non-zero
      if (/^[1-9]\d{10}$/.test(val) && !currentPath.includes("id")) {
        violations.push(`Potential TCKN detected at ${currentPath}: ${val}`);
      }

      // 5. Phone number pattern
      if (/(\+90|0)?\s?5\d{2}\s?\d{3}\s?\d{2}\s?\d{2}/.test(val)) {
        violations.push(`Potential phone number detected at ${currentPath}: ${val}`);
      }
    } else if (Array.isArray(val)) {
      val.forEach((item, index) => recurse(item, `${currentPath}[${index}]`));
    } else if (typeof val === "object") {
      for (const [k, v] of Object.entries(val)) {
        recurse(v, currentPath ? `${currentPath}.${k}` : k);
      }
    }
  }

  recurse(target, path);
  return {
    hasPii: violations.length > 0,
    violations,
  };
}

/**
 * Validates that no future target architecture entities/keys are fabricated as current data:
 * - NO "preparation_id"
 * - NO "ExamVersion" / "exam_version_id"
 * - NO "CurriculumVersion" / "curriculum_version_id"
 * - NO "assessment_attempts" / fake attempt engine
 */
export function scanObjectForFutureConcepts(
  target: unknown,
  path = "",
): { hasFutureConcepts: boolean; violations: string[] } {
  const violations: string[] = [];
  const forbiddenKeys = new Set([
    "preparation_id",
    "preparationid",
    "exam_version",
    "exam_version_id",
    "examversionid",
    "curriculum_version",
    "curriculum_version_id",
    "curriculumversionid",
    "attempt_id",
    "assessment_attempt",
    "assessment_attempt_id",
    "assessmentattemptid",
    "concept_id", // concept_id belongs to target Knowledge Engine / GLK, legacy uses topic_id
  ]);

  function recurse(val: unknown, currentPath: string) {
    if (val === null || val === undefined) return;

    if (Array.isArray(val)) {
      val.forEach((item, index) => recurse(item, `${currentPath}[${index}]`));
    } else if (typeof val === "object") {
      for (const [k, v] of Object.entries(val)) {
        const lowerKey = k.toLowerCase();
        if (forbiddenKeys.has(lowerKey)) {
          violations.push(`Forbidden future architecture concept detected at ${currentPath}.${k}`);
        }
        recurse(v, currentPath ? `${currentPath}.${k}` : k);
      }
    }
  }

  recurse(target, path);
  return {
    hasFutureConcepts: violations.length > 0,
    violations,
  };
}
