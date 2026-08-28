import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { ProgressServiceClient } from "../../../../src/lib/api-edge/progress-client.js";

/**
 * PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — the three Progress seams the workbook /
 * wrong-answer-photo Server Actions now use instead of Core reads/writes:
 *   - PUT /v1/wrong-answers/:id/photo   (photo_path set/clear)
 *   - GET /v1/wrong-answers?ids=…       (bounded batch read for retrieval assembly)
 *   - GET /v1/reviews/active-topic-ids  (workbook coverage gap)
 * All against the dedicated Progress PostgreSQL; cross-user isolated; no Core
 * fallback anywhere.
 */
const USER_A = "a1a1a1a1-1111-4000-8000-0000000000a1";
const USER_B = "b2b2b2b2-2222-4000-8000-0000000000b2";
const TOKEN_A = "jwt-wbphoto-a";
const TOKEN_B = "jwt-wbphoto-b";
// CURRICULUM-IDENTITY-NORMALIZE-A: curriculum identity is a canonical
// @kpss/curriculum key, not a Core UUID.
const SUBJECT = "matematik";
const TOPIC_1 = "temel-kavramlar";
const TOPIC_2 = "bolme-bolunebilme";

let db: TestPostgresInstance;
let app: ProgressAppInstance;
let baseUrl: string;
let client: ProgressServiceClient;

async function createWrongAnswer(token: string, topicId = TOPIC_1): Promise<string> {
  const res = await fetch(`${baseUrl}/v1/wrong-answers`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      subjectId: SUBJECT,
      topicId,
      difficulty: "orta",
      mistakeReason: "dikkat_hatasi",
      correctReasoning: "test",
      tags: [],
    }),
  });
  if (!res.ok) throw new Error(`createWrongAnswer ${res.status}: ${await res.text()}`);
  return ((await res.json()) as { id: string }).id;
}

beforeAll(async () => {
  db = await createTestProgressDatabase();
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN_A, { sub: USER_A, email: "a@kpss.test", role: "authenticated" });
  verifier.registerMockToken(TOKEN_B, { sub: USER_B, email: "b@kpss.test", role: "authenticated" });

  app = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-wbphoto-test" },
    verifier,
    repositories: createPostgresProgressRepositories(db.sql),
  });
  const { port } = await app.server.listen(0);
  baseUrl = `http://127.0.0.1:${port}`;
  client = new ProgressServiceClient({ baseUrl, timeoutMs: 4000 });
});

afterAll(async () => {
  if (app) await app.close();
  if (db) await db.close();
});

afterEach(async () => {
  await db.sql`DELETE FROM sr_items WHERE user_id IN (${USER_A}::uuid, ${USER_B}::uuid)`;
  await db.sql`DELETE FROM wrong_answers WHERE user_id IN (${USER_A}::uuid, ${USER_B}::uuid)`;
  await db.sql`DELETE FROM user_topic_progress WHERE user_id IN (${USER_A}::uuid, ${USER_B}::uuid)`;
});

describe("PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — Progress seams", () => {
  it("setWrongAnswerPhoto writes and clears photo_path (own row)", async () => {
    const id = await createWrongAnswer(TOKEN_A);

    await client.setWrongAnswerPhoto(TOKEN_A, id, `${USER_A}/${id}.jpg`);
    expect((await client.getWrongAnswer(TOKEN_A, id))!.photoPath).toBe(`${USER_A}/${id}.jpg`);

    await client.setWrongAnswerPhoto(TOKEN_A, id, null);
    expect((await client.getWrongAnswer(TOKEN_A, id))!.photoPath).toBeNull();
  });

  it("setWrongAnswerPhoto on another user's row throws (404) — no silent write", async () => {
    const bId = await createWrongAnswer(TOKEN_B);
    await expect(client.setWrongAnswerPhoto(TOKEN_A, bId, `${USER_A}/x.jpg`)).rejects.toThrow();
    expect((await client.getWrongAnswer(TOKEN_B, bId))!.photoPath).toBeNull();
  });

  it("setWrongAnswerPhoto on a non-existent id throws (404)", async () => {
    await expect(
      client.setWrongAnswerPhoto(TOKEN_A, "deadbeef-0000-4000-8000-000000000000", "x.jpg"),
    ).rejects.toThrow();
  });

  it("getWrongAnswer is the ownership gate — null for another user's row", async () => {
    const bId = await createWrongAnswer(TOKEN_B);
    expect(await client.getWrongAnswer(TOKEN_A, bId)).toBeNull();
    expect(await client.getWrongAnswer(TOKEN_B, bId)).not.toBeNull();
  });

  it("listWrongAnswersByIds returns only the caller's matching rows", async () => {
    const a1 = await createWrongAnswer(TOKEN_A);
    const a2 = await createWrongAnswer(TOKEN_A);
    const b1 = await createWrongAnswer(TOKEN_B);

    const rows = await client.listWrongAnswersByIds(TOKEN_A, [a1, a2, b1]);
    expect(rows.map((r) => r.id).sort()).toEqual([a1, a2].sort());

    expect(await client.listWrongAnswersByIds(TOKEN_A, [])).toEqual([]);
  });

  it("getActiveReviewTopicIds — distinct topic ids of ACTIVE konu SR items only", async () => {
    // Completing a topic auto-creates an active konu SR item.
    for (const topicId of [TOPIC_1, TOPIC_2]) {
      const res = await fetch(`${baseUrl}/v1/progress/topics/${encodeURIComponent(topicId)}/complete`, {
        method: "POST",
        headers: { Authorization: `Bearer ${TOKEN_A}` },
      });
      expect(res.ok).toBe(true);
    }
    // A wrong-anchored SR item must NOT count.
    await createWrongAnswer(TOKEN_A, TOPIC_1);

    const ids = await client.getActiveReviewTopicIds(TOKEN_A);
    expect(ids.sort()).toEqual([TOPIC_1, TOPIC_2].sort());

    // Cross-user: B sees nothing.
    expect(await client.getActiveReviewTopicIds(TOKEN_B)).toEqual([]);
  });

  it("Progress unreachable — the seams fail safely, never a Core fallback", async () => {
    const dead = new ProgressServiceClient({ baseUrl: "http://127.0.0.1:1", timeoutMs: 300 });
    expect(await dead.listWrongAnswersByIds(TOKEN_A, ["a1a1a1a1-1111-4000-8000-000000000001"])).toEqual([]);
    expect(await dead.getActiveReviewTopicIds(TOKEN_A)).toEqual([]);
    await expect(dead.setWrongAnswerPhoto(TOKEN_A, "a1a1a1a1-1111-4000-8000-000000000001", "x.jpg")).rejects.toThrow();
  });
});
