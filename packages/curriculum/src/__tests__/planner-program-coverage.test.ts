import { describe, it, expect } from "vitest";

import { CANONICAL_MASTER_PROGRAM } from "@kpss/planner-program";
import { hasTopic, resolveSubjectKey } from "../index.js";

/**
 * Every subject/topic reference the canonical 82-day program carries MUST resolve
 * against the canonical curriculum identity. If the authored program or the
 * taxonomy drifts apart, this fails.
 */
describe("CURRICULUM-IDENTITY-FOUNDATION-A: @kpss/planner-program coverage", () => {
  it("resolves 276 / 276 referenced (subject, topic) pairs", () => {
    let referencedPairs = 0;
    let referencedSubjectsOnly = 0;
    const unresolved: string[] = [];

    for (const day of CANONICAL_MASTER_PROGRAM.days) {
      for (const task of day.tasks) {
        if (!task.subjectName) continue;

        const subjectKey = resolveSubjectKey(task.subjectName);
        if (!subjectKey) {
          unresolved.push(`subject "${task.subjectName}" (day ${day.dayNumber} #${task.sortOrder})`);
          continue;
        }

        if (task.topicKey) {
          referencedPairs++;
          if (!hasTopic(subjectKey, task.topicKey)) {
            unresolved.push(
              `topic "${subjectKey}::${task.topicKey}" (day ${day.dayNumber} #${task.sortOrder})`,
            );
          }
        } else {
          referencedSubjectsOnly++;
        }
      }
    }

    expect(unresolved).toEqual([]);
    expect(referencedPairs).toBe(276);
    // The current authored program always pairs a subject with a topic.
    expect(referencedSubjectsOnly).toBe(0);
  });
});
