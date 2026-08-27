/**
 * @fileoverview Deterministic content versioning metadata.
 * Computes a deterministic revision hash across the complete canonical question pool and lesson catalog.
 */

import { getCatalog, getQuestionPool } from "./catalog.js";
import { seedFromString } from "./rng.js";

let cachedVersion: { version: string; revision: string; totalQuestions: number; totalTopics: number } | null = null;

export function getContentVersion(): { version: string; revision: string; totalQuestions: number; totalTopics: number } {
  if (cachedVersion) return cachedVersion;

  const catalog = getCatalog();
  const pool = getQuestionPool();

  // Incorporate subjects, topics, and complete question items into deterministic hash
  const summaryParts: string[] = [
    "KPSS-CONTENT-V1",
    String(catalog.totalItems),
    String(catalog.totalTopics),
  ];

  for (const subject of catalog.subjects) {
    summaryParts.push(`${subject.slug}:${subject.itemCount}`);
  }

  for (const item of pool) {
    summaryParts.push(`${item.id}:${item.prompt}:${item.correct}:${item.distractors.join(",")}`);
  }

  const hash = seedFromString(summaryParts.join("|")).toString(16).padStart(8, "0");

  cachedVersion = {
    version: "1.0.0",
    revision: `rev-${hash}`,
    totalQuestions: catalog.totalItems,
    totalTopics: catalog.totalTopics,
  };

  return cachedVersion;
}
