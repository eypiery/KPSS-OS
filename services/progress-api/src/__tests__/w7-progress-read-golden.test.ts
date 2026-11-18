/**
 * W7-B — the progress-api READ-PATH GOLDEN (WAVE7_EXECUTION_BRIEF §4 W7-B scope (1), §3.4a item 7, Risk 3).
 *
 * `fixtures/w7-progress-read-golden.json` was captured by `support/legacy-read-capture.ts` from the UNMODIFIED
 * progress-api handlers on a seeded PostgreSQL 17 scratch database, before any Wave 7 write path existed. This file
 * re-runs the same capture and requires it to equal the fixture exactly (after the documented normalization list):
 *  - embedded lane (always runs under `npm test`): `createTestProgressDatabase` (embedded PG16 engine, or the database of
 *    `TEST_PROGRESS_DATABASE_URL`), so every window gate's full vitest run checks it;
 *  - PG17 lane (`W7_LIVE_PG_REQUIRED=1` + `W7_PROGRESS_LIVE_PG_URL`, T17): a fresh scratch database on the live lane.
 * The R2 and R3 gates re-run this file unmodified; editing the fixture to make a Wave 7 change pass defeats it.
 *
 * Re-capture (lead-approved only): `W7_LIVE_PG_REQUIRED=1 W7_PROGRESS_LIVE_PG_URL=… W7_PROGRESS_READ_GOLDEN_CAPTURE=1
 * npx vitest run <this file>` writes the fixture from the PG17 lane and then FAILS on purpose, so a capture run is never
 * green evidence.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createProgressScratchDatabase, W7_LIVE_PG_REQUIRED, type ProgressScratchDatabase } from "./support/w7-live-pg-lane.js";
import {
  createGoldenProgressApp,
  diffCaptures,
  GOLDEN_FORMAT_VERSION,
  GOLDEN_NORMALIZATION_LIST,
  seedAndCaptureLegacyReads,
  type GoldenCapture,
} from "./support/legacy-read-capture.js";
import type { ProgressAppInstance } from "../app.js";

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "w7-progress-read-golden.json");
const CAPTURE_MODE = process.env.W7_PROGRESS_READ_GOLDEN_CAPTURE === "1";

function loadGolden(): GoldenCapture {
  return JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as GoldenCapture;
}

async function captureOn(app: ProgressAppInstance): Promise<GoldenCapture> {
  const { port } = await app.server.listen(0);
  return seedAndCaptureLegacyReads(`http://127.0.0.1:${port}`);
}

describe("W7-B read golden — the fixture itself", () => {
  it("is a complete capture: format, normalization list, every listed route, and no 5xx", () => {
    const golden = loadGolden();
    expect(golden.formatVersion).toBe(GOLDEN_FORMAT_VERSION);
    expect(golden.normalization).toEqual(GOLDEN_NORMALIZATION_LIST);
    const names = golden.exchanges.map((x) => x.name);
    expect(new Set(names).size).toBe(names.length);
    for (const required of [
      "progress.overview",
      "progress.topics",
      "progress.topics.byId",
      "progress.export",
      "reviews.active-topic-ids",
      "reviews.due",
      "study-sessions.list",
      "study-sessions.task-total",
      "wrong-answers.list",
      "wrong-answers.byId",
      "internal.study-daily-activity",
      "internal.day-session-totals",
      "internal.ai-context",
      "internal.cron.sr-debt",
      "internal.cron.insight-inputs",
      "internal.cron.candidates",
      "internal.tasks.batch-total-questions",
      "internal.study-sessions.snapshot",
      "internal.review-items.snapshot",
      "internal.learner-state-evidence",
      "mutate.topics.complete",
      "mutate.reviews.submit",
      "mutate.study-sessions.create",
      "mutate.study-sessions.update",
      "mutate.study-sessions.delete",
      "mutate.wrong-answers.create",
      "mutate.wrong-answers.update",
      "mutate.wrong-answers.delete",
      "mutate.cron.mastery",
    ]) {
      expect(names, required).toContain(required);
    }
    for (const x of golden.exchanges) expect(x.status, x.name).toBeLessThan(500);
    // the reads carry real seeded values, not empty placeholders
    const exportBody = golden.exchanges.find((x) => x.name === "progress.export")!.body as Record<string, unknown[]>;
    expect(exportBody.studySessions).toHaveLength(4);
    expect(exportBody.srItems).toHaveLength(3);
    expect(golden.exchanges.filter((x) => x.mode === "shape").map((x) => x.status)).toEqual([200, 200, 200, 200, 200, 200, 200, 200, 200]);
  });

  it("bites: a scratch mutation of ONE field of a capture is reported as a difference", () => {
    const golden = loadGolden();
    expect(diffCaptures(golden, structuredClone(golden))).toEqual([]);
    const mutated = structuredClone(golden) as unknown as { exchanges: Array<{ name: string; body: unknown }> };
    const topics = mutated.exchanges.find((x) => x.name === "progress.topics.byId")!;
    (topics.body as Record<string, unknown>).masteryScore = 63;
    const diff = diffCaptures(golden, mutated as unknown as GoldenCapture);
    expect(diff).toEqual(["progress.topics.byId.body.masteryScore: 62 != 63"]);
    // a removed key and a changed shape bite too
    const shape = structuredClone(golden) as unknown as { exchanges: Array<{ name: string; body: unknown }> };
    const complete = shape.exchanges.find((x) => x.name === "mutate.topics.complete")!;
    delete (complete.body as Record<string, unknown>).isCompleted;
    expect(diffCaptures(golden, shape as unknown as GoldenCapture).some((d) => d.startsWith("mutate.topics.complete.body.isCompleted"))).toBe(true);
  });
});

describe.skipIf(CAPTURE_MODE)("W7-B read golden — embedded lane (unmodified progress-api handlers)", () => {
  let db: TestPostgresInstance;
  let app: ProgressAppInstance;

  beforeAll(async () => {
    db = await createTestProgressDatabase();
    app = createGoldenProgressApp(db.sql);
  });
  afterAll(async () => {
    await app?.close();
    await db?.close();
  });

  it("the live capture equals the committed golden exactly", async () => {
    const actual = await captureOn(app);
    expect(diffCaptures(loadGolden(), actual)).toEqual([]);
  });
});

describe.skipIf(!W7_LIVE_PG_REQUIRED)("W7-B read golden — PostgreSQL 17 lane", () => {
  let scratch: ProgressScratchDatabase;
  let app: ProgressAppInstance;

  beforeAll(async () => {
    scratch = await createProgressScratchDatabase("w7b_golden");
    app = createGoldenProgressApp(scratch.sql);
  });
  afterAll(async () => {
    await app?.close();
    await scratch?.drop();
  });

  it("the live capture equals the committed golden exactly", async () => {
    const actual = await captureOn(app);
    if (CAPTURE_MODE) {
      fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
      fs.writeFileSync(FIXTURE, `${JSON.stringify(actual, null, 2)}\n`, "utf8");
      throw new Error(`W7_PROGRESS_READ_GOLDEN_CAPTURE=1: fixture written to ${FIXTURE}; re-run without it (a capture run is never green)`);
    }
    expect(diffCaptures(loadGolden(), actual)).toEqual([]);
  });
});
