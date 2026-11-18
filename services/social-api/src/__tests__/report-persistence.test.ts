/**
 * W11-S test (1): reports are persisted in `social_reports`; the returned id is the DB id; a duplicate PENDING report
 * by the same reporter on the same target returns the same id (WAVE11_EXECUTION_BRIEF §4 "W11-S").
 *
 * Runs against the in-memory adapter and the Postgres adapter (existing `test-pg-helper`: live PG when
 * TEST_SOCIAL_DATABASE_URL is set, else embedded PG16). The concurrent dedup proof is in `social-tx.live-pg.test.ts`.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { isServiceError } from "@kpss/contracts";
import { StandaloneSocialService } from "../domain/social-service.js";
import { createInMemorySocialRepositories } from "../adapters/in-memory-social-repository.js";
import { createPostgresSocialRepositories } from "../adapters/postgres-social-repository.js";
import { createTestSocialDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import type { SocialRepositories } from "../domain/ports.js";

const REPORTER = "a1111111-0000-4000-8000-0000000000a1";
const OTHER_REPORTER = "a2222222-0000-4000-8000-0000000000a2";
const MODERATOR = "a3333333-0000-4000-8000-0000000000a3";
const AUTHOR = "a4444444-0000-4000-8000-0000000000a4";

async function expectStatus(promise: Promise<unknown>, status: number): Promise<void> {
  try {
    await promise;
    expect.unreachable(`expected HTTP ${status}`);
  } catch (err) {
    expect(isServiceError(err)).toBe(true);
    if (isServiceError(err)) expect(err.statusCode).toBe(status);
  }
}

function suite(label: string, makeRepos: () => Promise<{ repos: SocialRepositories; close: () => Promise<void> }>) {
  describe(`W11-S report persistence (${label})`, () => {
    let repos: SocialRepositories;
    let close: () => Promise<void>;
    let service: StandaloneSocialService;

    beforeAll(async () => {
      ({ repos, close } = await makeRepos());
      service = new StandaloneSocialService(repos);
    });

    afterAll(async () => {
      await close();
    });

    it("(1) persists the report and returns the DB id; a duplicate pending report returns the same id", async () => {
      const post = await service.createPost(AUTHOR, { caption: "rapor hedefi", visibility: "public" });
      const first = await service.reportContent(REPORTER, { targetType: "post", targetId: post.id, reason: "spam" });
      expect(first.success).toBe(true);

      const stored = await repos.reports.findById(first.reportId);
      expect(stored).not.toBeNull();
      expect(stored?.id).toBe(first.reportId);
      expect(stored?.reporterUserId).toBe(REPORTER);
      expect(stored?.targetType).toBe("post");
      expect(stored?.targetId).toBe(post.id);
      expect(stored?.reason).toBe("spam");
      expect(stored?.status).toBe("pending");

      const duplicate = await service.reportContent(REPORTER, {
        targetType: "post",
        targetId: post.id,
        reason: "harassment",
        description: "ikinci kez",
      });
      expect(duplicate.reportId).toBe(first.reportId);
      const pending = await repos.reports.listByStatus("pending");
      expect(pending.filter((r) => r.targetId === post.id && r.reporterUserId === REPORTER)).toHaveLength(1);

      // Another reporter on the same target gets their own report.
      const other = await service.reportContent(OTHER_REPORTER, { targetType: "post", targetId: post.id, reason: "spam" });
      expect(other.reportId).not.toBe(first.reportId);
    });

    it("dedup applies only while pending: after the report is resolved, a new report gets a new id", async () => {
      const post = await service.createPost(AUTHOR, { caption: "ikinci hedef", visibility: "public" });
      const first = await service.reportContent(REPORTER, { targetType: "post", targetId: post.id, reason: "spam" });
      await repos.moderation.grantModerator(MODERATOR, "test-operator");
      await service.resolveReport(MODERATOR, first.reportId, "dismiss");

      const again = await service.reportContent(REPORTER, { targetType: "post", targetId: post.id, reason: "spam" });
      expect(again.reportId).not.toBe(first.reportId);
      expect((await repos.reports.findById(first.reportId))?.status).toBe("dismissed");
      expect((await repos.reports.findById(again.reportId))?.status).toBe("pending");
    });

    it("rejects an unsupported target type, a missing reason and over-long fields (nothing written)", async () => {
      const before = (await repos.reports.listByStatus("pending", { limit: 100 })).length;
      await expectStatus(
        service.reportContent(REPORTER, { targetType: "user" as never, targetId: AUTHOR, reason: "spam" }),
        400
      );
      await expectStatus(service.reportContent(REPORTER, { targetType: "post", targetId: AUTHOR, reason: "" }), 400);
      await expectStatus(
        service.reportContent(REPORTER, { targetType: "post", targetId: "x".repeat(65), reason: "spam" }),
        400
      );
      await expectStatus(
        service.reportContent(REPORTER, { targetType: "post", targetId: AUTHOR, reason: "r".repeat(129) }),
        400
      );
      expect((await repos.reports.listByStatus("pending", { limit: 100 })).length).toBe(before);
    });
  });
}

suite("in-memory adapter", async () => ({ repos: createInMemorySocialRepositories(), close: async () => undefined }));

suite("postgres adapter", async () => {
  const db: TestPostgresInstance = await createTestSocialDatabase();
  return { repos: createPostgresSocialRepositories(db.sql), close: () => db.close() };
});
