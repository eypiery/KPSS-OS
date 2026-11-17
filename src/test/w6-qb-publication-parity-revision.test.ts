/**
 * W6-Q (WAVE6_EXECUTION_BRIEF §4 "W6-Q", §1 C11(b)) — the Question Bank publication parity target is the study-content
 * pool content-api serves today. This file pins the revision seam between the two runtimes: the revision content-api
 * reports (`getContentVersion().revision`, imported through the same `@kpss/study-content` specifier its routes use) is
 * exactly the pool the Spring Question Bank imports by default (`baseline/study-content-pool.current`), and that pool file
 * carries the same revision inside it. The item-level parity (487/487) is proven on the Spring side by
 * `QuestionBankPublicationParityIT` against the live package (driver `w6-question-delivery-driver.ts`, step `pool`).
 * No database, no network.
 */

import fs from "node:fs";
import path from "node:path";
import { getContentVersion } from "@kpss/study-content";
import { describe, expect, it } from "vitest";

const BASELINE_DIR = path.resolve(__dirname, "../../services/spring-platform/platform-question-bank/src/main/resources/baseline");
const POINTER = path.join(BASELINE_DIR, "study-content-pool.current");
const FILE_NAME = /^study-content-pool\.([A-Za-z0-9._-]{1,48})\.json$/;

function pointedFileName(): string {
  const raw = fs.readFileSync(POINTER, "utf8");
  // the pointer is one line: the file name, LF-terminated, nothing else
  expect(raw).toMatch(/^[^\r\n]+\n?$/);
  return raw.trim();
}

describe("W6-Q — QB publication parity revision seam", () => {
  it("getContentVersion().revision equals the study-content-pool.current pointer", () => {
    const fileName = pointedFileName();
    const match = FILE_NAME.exec(fileName);
    expect(match, `pointer ${JSON.stringify(fileName)} names a study-content-pool.<revision>.json file`).not.toBeNull();
    expect(match![1]).toBe(getContentVersion().revision);
  });

  it("the pointed pool file exists and carries the same revision, content version and question count inside it", () => {
    const version = getContentVersion();
    const file = path.join(BASELINE_DIR, pointedFileName());
    expect(fs.existsSync(file)).toBe(true);
    const pool = JSON.parse(fs.readFileSync(file, "utf8")) as {
      revision: unknown;
      contentVersion: unknown;
      totalQuestions: unknown;
      items: unknown[];
    };
    expect(pool.revision).toBe(version.revision);
    expect(pool.contentVersion).toBe(version.version);
    expect(pool.totalQuestions).toBe(version.totalQuestions);
    expect(pool.items).toHaveLength(version.totalQuestions);
  });
});
