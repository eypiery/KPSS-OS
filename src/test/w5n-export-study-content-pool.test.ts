/**
 * W5-N — the `@kpss/study-content` pool export for the Spring Question Bank import (scripts/qb/export-study-content-pool.ts).
 * No database: the export reads the in-repo package only. Proves the checked-in file is current (`--check`, in process and
 * through the real CLI), deterministic and canonical, that it carries exactly the pool (counts 487 = 116/157/105/109/0),
 * names every non-pool challenge with a reason, never carries `sectionTitle`, and fails closed on an inconsistent pool.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getContentVersion, getPlayableLessons, getQuestionPool } from "../../packages/study-content/src/index";
import {
  DEFAULT_OUT_DIR,
  STUDY_CONTENT_POOL_FORMAT,
  STUDY_CONTENT_POOL_POINTER,
  StudyContentPoolExportError,
  buildStudyContentPoolExport,
  checkStudyContentPoolFiles,
  serializeStudyContentPoolExport,
  studyContentPoolFileName,
  studyContentPoolFiles,
  writeStudyContentPoolFiles,
} from "../../scripts/qb/export-study-content-pool";

const ROOT = path.resolve(__dirname, "../..");
const SCRIPT = "scripts/qb/export-study-content-pool.ts";

describe("W5-N — study-content pool export", () => {
  it("the checked-in pool file and pointer are current (--check, in process)", () => {
    expect(checkStudyContentPoolFiles()).toEqual([]);
    const revision = getContentVersion().revision;
    expect(fs.readFileSync(path.join(DEFAULT_OUT_DIR, STUDY_CONTENT_POOL_POINTER), "utf8").trim()).toBe(studyContentPoolFileName(revision));
  });

  it("the real CLI --check exits 0 on the checked-in files", () => {
    const out = execFileSync(process.execPath, [path.join(ROOT, "node_modules/tsx/dist/cli.mjs"), SCRIPT, "--check"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(out).toContain("is current");
  }, 60_000);

  it("carries exactly the pool: 487 = 116/157/105/109/0, every id once, pinned to the content revision", () => {
    const data = buildStudyContentPoolExport();
    const version = getContentVersion();
    expect(data.format).toBe(STUDY_CONTENT_POOL_FORMAT);
    expect(data.revision).toBe(version.revision);
    expect(data.contentVersion).toBe(version.version);
    expect(data.totalQuestions).toBe(487);
    expect(data.items).toHaveLength(487);
    expect(data.subjects).toEqual({ turkce: 116, matematik: 157, tarih: 105, cografya: 109, vatandaslik: 0 });
    const ids = data.items.map((i) => i.legacyId);
    expect(new Set(ids).size).toBe(487);
    expect(new Set(ids)).toEqual(new Set(getQuestionPool().map((i) => i.id)));
    // ascending UTF-16 code-unit order, never locale order
    expect(ids).toEqual([...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    // content copied verbatim (legacy ids never renamed, distractor order kept)
    const byId = new Map(getQuestionPool().map((i) => [i.id, i]));
    for (const item of data.items) {
      const src = byId.get(item.legacyId)!;
      expect(item.prompt).toBe(src.prompt);
      expect(item.correct).toBe(src.correct);
      expect(item.distractors).toEqual(src.distractors);
      expect(item.explanation).toEqual(src.explanation);
      expect(item.distractors.length).toBeGreaterThanOrEqual(3);
      expect(item.distractors.length).toBeLessThanOrEqual(10);
    }
  });

  it("names every challenge left out of the pool (142) with a reason, disjoint from the pool", () => {
    const data = buildStudyContentPoolExport();
    const challenges = getPlayableLessons().flatMap((l) => l.sections.filter((s) => s.challenge !== null).map((s) => `${l.topicSlug}#${s.step}`));
    expect(data.nonPoolChallenges).toHaveLength(142);
    expect(data.items.length + data.nonPoolChallenges.length).toBe(challenges.length);
    const poolIds = new Set(data.items.map((i) => i.legacyId));
    for (const c of data.nonPoolChallenges) {
      expect(poolIds.has(c.legacyId)).toBe(false);
      expect(c.reason.length).toBeGreaterThan(0);
    }
    expect(new Set([...poolIds, ...data.nonPoolChallenges.map((c) => c.legacyId)])).toEqual(new Set(challenges));
  });

  it("never carries sectionTitle (decision T8) nor any title/label field", () => {
    const text = studyContentPoolFiles().fileText;
    expect(text).not.toMatch(/"sectionTitle"|"topicTitle"|"subjectLabel"|"correctIndex"/);
  });

  it("is deterministic and canonical: sorted members, 2-space, LF, one trailing newline", () => {
    const a = studyContentPoolFiles().fileText;
    const b = serializeStudyContentPoolExport(buildStudyContentPoolExport());
    expect(b).toBe(a);
    expect(a.endsWith("}\n")).toBe(true);
    expect(a.endsWith("\n\n")).toBe(false);
    expect(a.includes("\r")).toBe(false);
    const parsed = JSON.parse(a) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual([...Object.keys(parsed)].sort());
    expect(JSON.stringify(parsed, null, 2) + "\n").toBe(a);
  });

  it("--check reports a stale, missing or mis-pointed export and write fixes it without deleting older revisions", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "w5n-pool-"));
    try {
      const files = studyContentPoolFiles();
      expect(checkStudyContentPoolFiles(dir, files)).toEqual([`${files.fileName} is missing`, `${STUDY_CONTENT_POOL_POINTER} is missing`]);
      fs.writeFileSync(path.join(dir, "study-content-pool.rev-older.json"), "{}\n");
      writeStudyContentPoolFiles(dir, files);
      expect(checkStudyContentPoolFiles(dir, files)).toEqual([]);
      expect(fs.existsSync(path.join(dir, "study-content-pool.rev-older.json"))).toBe(true);
      // CRLF line ends from a checkout are tolerated
      fs.writeFileSync(path.join(dir, files.fileName), files.fileText.replace(/\n/g, "\r\n"));
      expect(checkStudyContentPoolFiles(dir, files)).toEqual([]);
      fs.writeFileSync(path.join(dir, files.fileName), files.fileText.replace("Türkiye", "Turkiye"));
      expect(checkStudyContentPoolFiles(dir, files)).toEqual([`${files.fileName} differs from the live @kpss/study-content pool`]);
      fs.writeFileSync(path.join(dir, STUDY_CONTENT_POOL_POINTER), "study-content-pool.rev-older.json\n");
      expect(checkStudyContentPoolFiles(dir, files)).toContain(`${STUDY_CONTENT_POOL_POINTER} does not name ${files.fileName}`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails closed on an inconsistent pool", () => {
    const pool = getQuestionPool();
    const lessons = getPlayableLessons();
    const version = getContentVersion();
    expect(() => buildStudyContentPoolExport({ pool, lessons, version: { ...version, totalQuestions: 486 } })).toThrow(StudyContentPoolExportError);
    expect(() => buildStudyContentPoolExport({ pool: [...pool, pool[0]], lessons, version: { ...version, totalQuestions: 488 } })).toThrow(/duplicate pool id/);
    expect(() =>
      buildStudyContentPoolExport({ pool: [{ ...pool[0], subjectSlug: "felsefe" }, ...pool.slice(1)], lessons, version }),
    ).toThrow(/unknown subject/);
    expect(() => buildStudyContentPoolExport({ pool, lessons, version: { ...version, revision: "../escape" } })).toThrow(/file-name-safe/);
  });
});
