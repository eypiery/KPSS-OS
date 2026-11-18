import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

import {
  CANONICAL_SUBJECTS,
  CANONICAL_TOPICS,
  CANONICAL_SUBJECT_KEYS,
  CURRICULUM_VERSION,
  getSubjectByKey,
  getSubjectByName,
  getTopic,
  hasTopic,
  resolveSubjectKey,
} from "../index.js";
import { projectCurriculum, renderCurriculumDataFile } from "../../../../scripts/generate-curriculum.js";

const DATA_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "data",
  "curriculum-data.ts",
);

describe("CURRICULUM-IDENTITY-FOUNDATION-A: canonical taxonomy identity", () => {
  it("1. Generated projection has ZERO drift from the authored source", () => {
    const expected = renderCurriculumDataFile(projectCurriculum());
    const actual = fs.readFileSync(DATA_FILE, "utf-8");
    expect(actual).toBe(expected);
  });

  it("2. Generation is deterministic (stable across repeated runs)", () => {
    const a = renderCurriculumDataFile(projectCurriculum());
    const b = renderCurriculumDataFile(projectCurriculum());
    expect(a).toBe(b);
  });

  it("3. Exactly 6 subjects with the canonical keys", () => {
    expect(CANONICAL_SUBJECTS.length).toBe(6);
    expect([...CANONICAL_SUBJECT_KEYS]).toEqual([
      "turkce",
      "matematik",
      "tarih",
      "cografya",
      "vatandaslik",
      "guncel",
    ]);
    expect(CURRICULUM_VERSION).toBe("1.0");
  });

  it("4. Exactly 104 topics; subject keys unique; (subjectKey, topicKey) composite unique", () => {
    expect(CANONICAL_TOPICS.length).toBe(104);

    const subjectKeys = CANONICAL_SUBJECTS.map((s) => s.key);
    expect(new Set(subjectKeys).size).toBe(subjectKeys.length);

    const composites = CANONICAL_TOPICS.map((t) => `${t.subjectKey}::${t.key}`);
    expect(new Set(composites).size).toBe(composites.length);

    // W7-H (WAVE7 §1 C12): progress rows carry the topic key ALONE, so the Spring learning-map seam
    // (CanonicalTopicKeyIndex) needs every topic key to be globally unique across subjects.
    const topicKeys = CANONICAL_TOPICS.map((t) => t.key);
    expect(new Set(topicKeys).size).toBe(topicKeys.length);

    // Every topic belongs to a known subject.
    for (const t of CANONICAL_TOPICS) {
      expect(CANONICAL_SUBJECT_KEYS).toContain(t.subjectKey);
    }
  });

  it("5. Subject name -> key resolution (accepts canonical name or key)", () => {
    expect(resolveSubjectKey("Türkçe")).toBe("turkce");
    expect(resolveSubjectKey("Matematik")).toBe("matematik");
    expect(resolveSubjectKey("Güncel Bilgiler")).toBe("guncel");
    expect(resolveSubjectKey("turkce")).toBe("turkce");
    expect(getSubjectByName("Coğrafya")?.key).toBe("cografya");
    expect(getSubjectByKey("tarih")?.name).toBe("Tarih");
  });

  it("6. Unknown subject / unknown topic fail closed", () => {
    expect(resolveSubjectKey("Geometri")).toBeNull();
    expect(resolveSubjectKey("")).toBeNull();
    expect(getSubjectByKey("nope")).toBeNull();

    expect(hasTopic("turkce", "sozcukte-anlam")).toBe(true);
    expect(getTopic("turkce", "sozcukte-anlam")?.name).toBe("Sözcükte Anlam");
    expect(hasTopic("turkce", "not-a-real-topic")).toBe(false);
    expect(hasTopic("matematik", "sozcukte-anlam")).toBe(false); // right topic, wrong subject
    expect(getTopic("nope", "nope")).toBeNull();
  });
});
