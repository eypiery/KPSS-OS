/**
 * @fileoverview W4-R — the read route reports causal coverage (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-R";
 * PLATFORM_ARCHITECTURE §R6 step 4, §R7).
 *
 * Over real HTTP: with an optional `causal` highwater the response additionally carries `causalCoverage`, one entry per
 * highwater source, `covered` iff the learner's applied watermark (the same `sources[].watermark` of the response) is at
 * or past it — at, below and above the watermark, for a WARMING / unknown source (watermark 0) and with several sources.
 * Without the parameter the response is exactly the W4-O response (no coverage field). A malformed highwater (unknown
 * source, duplicate, zero / negative / non-integer / unsafe sequence, too many entries, repeated parameter) is 400 without
 * echoing anything; auth still runs first. The tiles never change because of a highwater (the route never waits).
 */

import { randomUUID } from "node:crypto";
import { LEARNER_HOME_ROUTE_PATH, isLearnerHomeResponse } from "@kpss/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recordLearnerHomePreparation } from "../projection/learner-home-read-model.js";
import { LEARNER_HOME_PROJECTION } from "../projection/study-session-source.js";
import { createReadApiServer, startReadApiServer } from "../server/read-api-server.js";
import { createTestL4Database, type TestDb } from "./test-db.js";

const CREDENTIALS = { core: "core-pair-credential-1", "read-api": "read-api-pair-credential-2" } as const;
const PREP = "00000000-0000-4000-8000-00000000c0c1";
const NOW = new Date("2026-11-11T09:00:00Z");
/** Applied watermarks of the fixture learner, per source. */
const WATERMARKS = {
  "progress.study_sessions": 7,
  "planner.days": 12,
  "assessment.exams": 3,
  "progress.review_items": 5,
} as const;

let db: TestDb;
let server: ReturnType<typeof createReadApiServer>;
let base: string;
let learner: string;

/** A learner whose four sources are LIVE at WATERMARKS and whose insights source has NO checkpoint (WARMING, 0). */
async function fixtureLearner(): Promise<string> {
  const userId = randomUUID();
  for (const [source, watermark] of Object.entries(WATERMARKS)) {
    await db.sql`
      INSERT INTO projection_checkpoints (projection_name, projection_version, source_name, source_stream, user_id, bootstrap_mode, baseline_attached, last_applied_sequence, highest_seen_sequence, stream_state)
      VALUES (${LEARNER_HOME_PROJECTION.name}, ${LEARNER_HOME_PROJECTION.version}, ${source}, ${userId}, ${userId}::uuid, 'SNAPSHOT_REQUIRED', true, ${watermark}, ${watermark}, 'LIVE')
    `;
  }
  await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
  return userId;
}

beforeAll(async () => {
  db = await createTestL4Database();
  server = createReadApiServer({ sql: db.sql, serviceAuthCallersJson: JSON.stringify(CREDENTIALS), now: () => NOW });
  const { port } = await startReadApiServer(server, 0, "127.0.0.1");
  base = `http://127.0.0.1:${port}`;
  learner = await fixtureLearner();
});
afterAll(async () => {
  await server?.close();
  await db?.close();
});

async function get(query: string, caller: keyof typeof CREDENTIALS | null = "core"): Promise<{ status: number; body: Record<string, unknown>; text: string }> {
  const headers: Record<string, string> = caller === null ? {} : { "x-service-caller": caller, "x-service-auth": CREDENTIALS[caller] };
  const res = await fetch(`${base}${LEARNER_HOME_ROUTE_PATH}?${query}`, { headers });
  const text = await res.text();
  return { status: res.status, body: JSON.parse(text) as Record<string, unknown>, text };
}

const withCausal = (userId: string, causal: string): string => `userId=${userId}&causal=${encodeURIComponent(causal)}`;

describe("W4-R read route — causal coverage", () => {
  it("without a highwater the response is the plain W4-O response (no causalCoverage)", async () => {
    const res = await get(`userId=${learner}`);
    expect(res.status).toBe(200);
    expect(isLearnerHomeResponse(res.body)).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(res.body, "causalCoverage")).toBe(false);
  });

  it("a highwater AT the applied watermark is covered; ABOVE it is not; BELOW it is", async () => {
    for (const [hw, covered] of [
      [12, true],
      [13, false],
      [1, true],
    ] as const) {
      const res = await get(withCausal(learner, `planner.days:${hw}`));
      expect(res.status, String(hw)).toBe(200);
      expect(res.body.causalCoverage, String(hw)).toEqual([{ source: "planner.days", highwater: hw, covered }]);
    }
  });

  it("several sources are reported in the canonical source order; a WARMING / never-attached source is never covered", async () => {
    const res = await get(withCausal(learner, "analytics.insights:1,progress.review_items:6,progress.study_sessions:7,assessment.exams:2"));
    expect(res.status).toBe(200);
    expect(res.body.causalCoverage).toEqual([
      { source: "progress.study_sessions", highwater: 7, covered: true },
      { source: "assessment.exams", highwater: 2, covered: true },
      { source: "progress.review_items", highwater: 6, covered: false },
      { source: "analytics.insights", highwater: 1, covered: false },
    ]);
  });

  it("the coverage agrees with the response's own sources[].watermark, and the tiles are identical with or without a highwater", async () => {
    const plain = await get(`userId=${learner}`);
    const causal = await get(withCausal(learner, "planner.days:99,progress.review_items:5"));
    const { causalCoverage, ...rest } = causal.body;
    expect(rest).toEqual(plain.body);
    const sources = plain.body.sources as Array<{ source: string; watermark: number }>;
    for (const entry of causalCoverage as Array<{ source: string; highwater: number; covered: boolean }>) {
      const watermark = sources.find((s) => s.source === entry.source)!.watermark;
      expect(entry.covered).toBe(watermark >= entry.highwater);
    }
  });

  it("an unknown learner (all sources WARMING at 0) reports every highwater source uncovered", async () => {
    const res = await get(withCausal(randomUUID(), "planner.days:1"));
    expect(res.status).toBe(200);
    expect(res.body.causalCoverage).toEqual([{ source: "planner.days", highwater: 1, covered: false }]);
  });

  it("rejects a malformed highwater with 400 and echoes nothing", async () => {
    const bad = [
      "",
      "planner.days",
      "planner.days:",
      "planner.days:0",
      "planner.days:-1",
      "planner.days:1.5",
      "planner.days:01",
      "planner.days:99999999999999999",
      "planner.days:1,planner.days:2",
      "learner.secrets:1",
      "planner.days:1;progress.review_items:2",
      "planner.days:1,",
      `progress.study_sessions:1,planner.days:1,assessment.exams:1,progress.review_items:1,analytics.insights:1,planner.days:2`,
      `planner.days:${"1".repeat(300)}`,
    ];
    for (const causal of bad) {
      const res = await get(withCausal(learner, causal));
      expect(res.status, causal).toBe(400);
      expect(res.body, causal).toMatchObject({ success: false, error: { code: "BAD_REQUEST" } });
      expect(res.text).not.toContain(learner);
    }
    const twice = await get(`userId=${learner}&causal=planner.days:1&causal=planner.days:2`);
    expect(twice.status).toBe(400);
  });

  it("authentication still runs first: an unauthenticated or non-core caller with a highwater is 403", async () => {
    expect((await get(withCausal(learner, "planner.days:1"), null)).status).toBe(403);
    expect((await get(withCausal(learner, "not-valid"), "read-api")).status).toBe(403);
  });
});
