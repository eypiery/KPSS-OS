/**
 * @fileoverview W4-R — the Analytics insight command routes report the causal position of their write
 * (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-R"; PLATFORM_ARCHITECTURE §R6).
 *
 * Against the real PostgreSQL repository (embedded PGlite under `npm test`): mark-read and archive return, additively,
 * `causal: { stream: "analytics.insights", streamSequence }` — the `aggregateVersion` of the LAST `insight.changed` event
 * the transaction committed (= the learner stream position right after the write). Marking an insight read that is
 * already read emits nothing and carries NO `causal` field. Synthetic learners only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CreateInsightInput } from "@kpss/contracts";
import { TestTokenVerifier } from "@kpss/service-core";
import { createTestAnalyticsDatabase, type TestAnalyticsPostgresInstance } from "./test-pg-helper.js";
import { PostgresInsightsRepository } from "../adapters/postgres-insights-repository.js";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../app.js";
import { readInsightStreamSequence } from "../events/insight-stream.js";

const TOKEN = "w4r-analytics-jwt";

let db: TestAnalyticsPostgresInstance;
let repo: PostgresInsightsRepository;
let app: AnalyticsAppInstance;
let base: string;
let userId: string;

function signal(key: string): CreateInsightInput {
  return {
    type: "zayif_konu",
    severity: "uyari",
    title: `Zayıf konu: ${key}`,
    body: `${key} konusunda düşüş var.`,
    subjectId: "matematik",
    topicId: key,
    ruleKey: "R1",
    dedupeKey: `R1:${key}`,
  };
}

async function post(path: string): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: "{}",
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

beforeAll(async () => {
  db = await createTestAnalyticsDatabase();
  repo = new PostgresInsightsRepository(db.sql);
  userId = randomUUID();
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN, { sub: userId, role: "authenticated" });
  app = createAnalyticsApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-analytics-w4r-causal",
      serviceAuthCallersJson: JSON.stringify({ core: "synthetic-w4r-core-to-analytics-credential" }),
    },
    verifier,
    insightsRepository: repo,
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
});

afterAll(async () => {
  await app?.close();
  await db?.close();
});

describe("W4-R — Analytics insight command responses carry the causal position", () => {
  it("mark-read: causal = analytics.insights at the stream position after the write", async () => {
    const { id } = await repo.createInsight(userId, signal("read"));
    const before = await readInsightStreamSequence(db.sql, userId);
    const res = await post(`/v1/insights/${id}/read`);
    expect(res.status).toBe(200);
    const after = await readInsightStreamSequence(db.sql, userId);
    expect(after).toBe(before + 1);
    expect(res.json).toEqual({ ok: true, causal: { stream: "analytics.insights", streamSequence: after } });
  });

  it("mark-read of an insight that is already read emits nothing and carries NO causal field", async () => {
    const { id } = await repo.createInsight(userId, signal("again"));
    await repo.markInsightRead(userId, id);
    const before = await readInsightStreamSequence(db.sql, userId);
    const res = await post(`/v1/insights/${id}/read`);
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ ok: true });
    expect(await readInsightStreamSequence(db.sql, userId)).toBe(before);
  });

  it("archive: causal = analytics.insights at the stream position after the write", async () => {
    const { id } = await repo.createInsight(userId, signal("archive"));
    const before = await readInsightStreamSequence(db.sql, userId);
    const res = await post(`/v1/insights/${id}/archive`);
    expect(res.status).toBe(200);
    const after = await readInsightStreamSequence(db.sql, userId);
    expect(after).toBe(before + 1);
    expect(res.json).toEqual({ ok: true, causal: { stream: "analytics.insights", streamSequence: after } });
  });

  it("a refused write (unknown insight) carries no causal field", async () => {
    const res = await post(`/v1/insights/${randomUUID()}/archive`);
    expect(res.status).toBe(404);
    expect(Object.prototype.hasOwnProperty.call(res.json, "causal")).toBe(false);
  });
});
