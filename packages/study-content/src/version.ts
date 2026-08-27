/**
 * @fileoverview Deterministic content versioning metadata.
 */

import { getCatalog } from "./catalog.js";
import { seedFromString } from "./rng.js";

export function getContentVersion(): { version: string; revision: string; totalQuestions: number; totalTopics: number } {
  const catalog = getCatalog();
  const summaryStr = `KPSS-CONTENT-V1:${catalog.totalItems}:${catalog.totalTopics}:${catalog.subjects.map((s) => `${s.slug}:${s.itemCount}`).join(",")}`;
  const hash = seedFromString(summaryStr).toString(16).padStart(8, "0");

  return {
    version: "1.0.0",
    revision: `rev-${hash}`,
    totalQuestions: catalog.totalItems,
    totalTopics: catalog.totalTopics,
  };
}
