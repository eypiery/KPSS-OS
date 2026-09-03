/**
 * @fileoverview Validation tests for Wave 0 sanitized test dataset (W0-G2).
 *
 * Verifies that:
 * 1. Dataset metadata and versioning are valid.
 * 2. At least two distinct synthetic users exist (we provide 3: newbie, mid_progress, mature).
 * 3. All required representative learner states are represented across the dataset.
 * 4. Dataset is strictly PII-free and contains no production secrets.
 * 5. No future-only architecture concepts (preparation_id, ExamVersion, attempt engine) are fabricated.
 * 6. Internal referential integrity is preserved across all child records.
 * 7. Dataset is deterministic and reusable for later test reconciliation.
 */

import { describe, expect, it } from "vitest";
import {
  DATASET_FORMAT_VERSION,
  datasetMeta,
  getSyntheticLearnerByArchetype,
  getSyntheticLearnerById,
  referenceCatalog,
  scanObjectForFutureConcepts,
  scanObjectForPii,
  syntheticDataset,
  syntheticLearners,
} from "./test-data";

describe("W0-G2: Dataset Metadata & Structure", () => {
  it("dataset declares format version 1.0.0 with test environment flags", () => {
    expect(datasetMeta.datasetVersion).toBe(DATASET_FORMAT_VERSION);
    expect(datasetMeta.environment).toBe("test");
    expect(datasetMeta.isSynthetic).toBe(true);
    expect(datasetMeta.sanitized).toBe(true);
    expect(datasetMeta.containsPii).toBe(false);
  });

  it("dataset declares total users matching actual learner array length", () => {
    expect(syntheticLearners.length).toBe(datasetMeta.totalUsers);
    expect(syntheticLearners.length).toBeGreaterThanOrEqual(2);
    expect(syntheticLearners.length).toBe(3);
  });

  it("reference catalog contains standard KPSS subjects and topics", () => {
    expect(referenceCatalog.subjects.length).toBe(6);
    expect(referenceCatalog.topics.length).toBeGreaterThanOrEqual(10);

    const subjectNames = referenceCatalog.subjects.map((s) => s.name);
    expect(subjectNames).toContain("Türkçe");
    expect(subjectNames).toContain("Matematik");
    expect(subjectNames).toContain("Tarih");
    expect(subjectNames).toContain("Coğrafya");
    expect(subjectNames).toContain("Vatandaşlık");
    expect(subjectNames).toContain("Güncel Bilgiler");
  });
});

describe("W0-G2: Privacy, Security & Sanitization (Zero PII)", () => {
  it("dataset contains no production PII, JWT tokens, secrets, or real emails", () => {
    const piiScan = scanObjectForPii(syntheticDataset);
    expect(piiScan.hasPii).toBe(false);
    expect(piiScan.violations).toEqual([]);
  });

  it("all user emails strictly belong to synthetic test domains", () => {
    for (const learner of syntheticLearners) {
      expect(learner.profile.email).toMatch(/@test\.local$/);
    }
  });

  it("all display names are explicitly labeled as synthetic", () => {
    for (const learner of syntheticLearners) {
      expect(learner.profile.displayName).toMatch(/^Synthetic Learner/);
    }
  });
});

describe("W0-G2: Architectural Integrity (No Future Concepts Fabricated)", () => {
  it("dataset contains no future target concepts (no preparation_id, no ExamVersion, no fake attempts)", () => {
    const futureScan = scanObjectForFutureConcepts(syntheticDataset);
    expect(futureScan.hasFutureConcepts).toBe(false);
    expect(futureScan.violations).toEqual([]);
  });

  it("learner state strictly keys on user_id and topic_id (current legacy model)", () => {
    for (const learner of syntheticLearners) {
      for (const tp of learner.topicProgress) {
        expect(tp.userId).toBe(learner.profile.id);
        expect(typeof tp.topicId).toBe("string");
        expect(tp).not.toHaveProperty("preparationId");
        expect(tp).not.toHaveProperty("preparation_id");
      }
    }
  });
});

describe("W0-G2: Learner Archetypes & State Variety", () => {
  it("covers Newbie state: zero study sessions, zero topic progress, empty SR", () => {
    const newbie = getSyntheticLearnerByArchetype("newbie");
    expect(newbie).toBeDefined();
    expect(newbie!.profile.archetype).toBe("newbie");
    expect(newbie!.topicProgress.length).toBe(0);
    expect(newbie!.studySessions.length).toBe(0);
    expect(newbie!.srItems.length).toBe(0);
    expect(newbie!.srReviews.length).toBe(0);
    expect(newbie!.wrongAnswers.length).toBe(0);
    expect(newbie!.exams.length).toBe(0);

    // Initial program day with unstarted tasks
    expect(newbie!.programDays.length).toBe(1);
    expect(newbie!.tasks.length).toBeGreaterThan(0);
    expect(newbie!.tasks.every((t) => t.status === "bekliyor" && t.carryCount === 0)).toBe(true);
  });

  it("covers Mid-Progress state: partial progress, mixed mastery, dirty state, active SR", () => {
    const mid = getSyntheticLearnerByArchetype("mid_progress");
    expect(mid).toBeDefined();
    expect(mid!.profile.archetype).toBe("mid_progress");
    expect(mid!.topicProgress.length).toBeGreaterThanOrEqual(5);

    // Covers dirty mastery state (masteryCalculatedAt === null)
    const dirtyTopics = mid!.topicProgress.filter((tp) => tp.masteryCalculatedAt === null);
    expect(dirtyTopics.length).toBeGreaterThan(0);

    // Covers calculated mastery state (masteryCalculatedAt !== null)
    const cleanTopics = mid!.topicProgress.filter((tp) => tp.masteryCalculatedAt !== null);
    expect(cleanTopics.length).toBeGreaterThan(0);

    // Covers study sessions
    expect(mid!.studySessions.length).toBeGreaterThan(0);

    // Covers SR items & reviews
    expect(mid!.srItems.length).toBeGreaterThan(0);
    expect(mid!.srReviews.length).toBeGreaterThan(0);

    // Covers wrong answers
    expect(mid!.wrongAnswers.length).toBeGreaterThan(0);

    // Covers carryover in planner tasks
    const carriedTask = mid!.tasks.find((t) => t.carryCount > 0);
    expect(carriedTask).toBeDefined();
    expect(carriedTask!.carriedFromTaskId).not.toBeNull();

    // Covers practice exam
    expect(mid!.exams.length).toBe(1);
    expect(mid!.examSubjectResults.length).toBe(5);
  });

  it("covers Mature state: high mastery, high study volume, mature SR rungs, rest days, carry ceiling", () => {
    const mature = getSyntheticLearnerByArchetype("mature");
    expect(mature).toBeDefined();
    expect(mature!.profile.archetype).toBe("mature");
    expect(mature!.topicProgress.length).toBeGreaterThanOrEqual(4);

    // High mastery scores
    const allHighMastery = mature!.topicProgress.every((tp) => tp.masteryScore >= 80);
    expect(allHighMastery).toBe(true);

    // High study volume
    expect(mature!.studySessions.length).toBeGreaterThanOrEqual(3);

    // Mature SR: step 30 and 'kalici' status items present
    const permanentSr = mature!.srItems.find((item) => item.status === "kalici");
    expect(permanentSr).toBeDefined();
    expect(permanentSr!.currentStep).toBe(30);

    // Rest day present in program days
    const restDay = mature!.programDays.find((d) => d.isRestDay === true);
    expect(restDay).toBeDefined();

    // Carry ceiling reached in tasks (carryCount === 2)
    const ceilingTask = mature!.tasks.find((t) => t.carryCount === 2);
    expect(ceilingTask).toBeDefined();

    // Multiple practice exams showing progression
    expect(mature!.exams.length).toBe(3);
    expect(mature!.examSubjectResults.length).toBe(3);
  });

  it("retrieves learners by userId correctly", () => {
    for (const learner of syntheticLearners) {
      const found = getSyntheticLearnerById(learner.profile.id);
      expect(found).toBeDefined();
      expect(found!.profile.id).toBe(learner.profile.id);
    }
  });
});

describe("W0-G2: Internal Referential Integrity", () => {
  const topicIds = new Set(referenceCatalog.topics.map((t) => t.id));
  const subjectIds = new Set(referenceCatalog.subjects.map((s) => s.id));

  it("all topicProgress reference valid topics in the catalog", () => {
    for (const learner of syntheticLearners) {
      for (const tp of learner.topicProgress) {
        expect(topicIds.has(tp.topicId)).toBe(true);
      }
    }
  });

  it("all studySessions reference valid topics in the catalog", () => {
    for (const learner of syntheticLearners) {
      for (const ss of learner.studySessions) {
        expect(topicIds.has(ss.topicId)).toBe(true);
      }
    }
  });

  it("all tasks reference valid subjects and program days", () => {
    for (const learner of syntheticLearners) {
      const dayIds = new Set(learner.programDays.map((d) => d.id));
      for (const task of learner.tasks) {
        expect(dayIds.has(task.programDayId)).toBe(true);
        expect(subjectIds.has(task.subjectId)).toBe(true);
        if (task.topicId !== null) {
          expect(topicIds.has(task.topicId)).toBe(true);
        }
      }
    }
  });

  it("all carried tasks reference an existing task for the same user", () => {
    for (const learner of syntheticLearners) {
      const taskIds = new Set(learner.tasks.map((t) => t.id));
      for (const task of learner.tasks) {
        if (task.carriedFromTaskId !== null) {
          expect(taskIds.has(task.carriedFromTaskId)).toBe(true);
        }
      }
    }
  });

  it("all srReviews reference an existing srItem for the same user", () => {
    for (const learner of syntheticLearners) {
      const srItemIds = new Set(learner.srItems.map((item) => item.id));
      for (const review of learner.srReviews) {
        expect(srItemIds.has(review.srItemId)).toBe(true);
      }
    }
  });

  it("all wrong-answer SR items reference an existing wrongAnswer for the same user", () => {
    for (const learner of syntheticLearners) {
      const wrongAnswerIds = new Set(learner.wrongAnswers.map((wa) => wa.id));
      for (const item of learner.srItems) {
        if (item.refType === "yanlis") {
          expect(item.wrongAnswerId).not.toBeNull();
          expect(wrongAnswerIds.has(item.wrongAnswerId!)).toBe(true);
        }
      }
    }
  });

  it("all exam results reference an existing exam for the same user", () => {
    for (const learner of syntheticLearners) {
      const examIds = new Set(learner.exams.map((e) => e.id));
      for (const esr of learner.examSubjectResults) {
        expect(examIds.has(esr.examId)).toBe(true);
        expect(subjectIds.has(esr.subjectId)).toBe(true);
        // Verify net generated column formula parity
        const expectedNet = esr.correct - esr.wrong / 4;
        expect(esr.net).toBe(expectedNet);
      }
      for (const etr of learner.examTopicResults) {
        expect(examIds.has(etr.examId)).toBe(true);
        expect(topicIds.has(etr.topicId)).toBe(true);
      }
    }
  });
});
