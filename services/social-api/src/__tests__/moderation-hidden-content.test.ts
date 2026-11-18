/**
 * W11-S hidden content on the Postgres adapter (the SQL read filters): after a moderator hides a post / comment, it is
 * excluded from the timeline, discovery and profile feeds, from the post read and from comment reads; the moderator
 * role is a `social_moderators` row only and resolve writes exactly one audit row (WAVE11_EXECUTION_BRIEF §4 "W11-S").
 *
 * Uses the existing `test-pg-helper` (live PG when TEST_SOCIAL_DATABASE_URL is set, else embedded PG16); no
 * concurrency claim is made here (that is `social-tx.live-pg.test.ts`).
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { isServiceError } from "@kpss/contracts";
import { StandaloneSocialService } from "../domain/social-service.js";
import { createPostgresSocialRepositories } from "../adapters/postgres-social-repository.js";
import { createTestSocialDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import type { SocialRepositories } from "../domain/ports.js";

const AUTHOR = "d1111111-0000-4000-8000-0000000000d1";
const VIEWER = "d2222222-0000-4000-8000-0000000000d2";
const MODERATOR = "d3333333-0000-4000-8000-0000000000d3";

describe("W11-S hidden content (postgres adapter)", () => {
  let db: TestPostgresInstance;
  let repos: SocialRepositories;
  let service: StandaloneSocialService;

  beforeAll(async () => {
    db = await createTestSocialDatabase();
    repos = createPostgresSocialRepositories(db.sql);
    service = new StandaloneSocialService(repos);
    await service.updateProfile(AUTHOR, { displayName: "Yazar" });
    await service.updateProfile(VIEWER, { displayName: "Okur" });
  });

  afterAll(async () => {
    await db.close();
  });

  it("non-moderator cannot list or resolve (403); the grant is audited", async () => {
    await expect(service.listReports(VIEWER, "pending")).rejects.toSatisfy(
      (err: unknown) => isServiceError(err) && err.statusCode === 403
    );
    expect(await repos.moderation.grantModerator(MODERATOR, "pg-operator")).toBe(true);
    expect(await repos.moderation.grantModerator(MODERATOR, "pg-operator")).toBe(false);
    const grants = await repos.moderation.listActions({ targetType: "moderator", targetId: MODERATOR });
    expect(grants).toHaveLength(1);
    expect(grants[0]).toMatchObject({ action: "grant", operator: "pg-operator" });
    expect(await repos.moderation.isModerator(MODERATOR)).toBe(true);
    expect(await repos.moderation.isModerator("not-a-uuid")).toBe(false);
  });

  it("a hidden post is excluded from every read for every viewer; one audit row", async () => {
    await service.followUser(VIEWER, AUTHOR);
    const post = await service.createPost(AUTHOR, { caption: "gizlenecek gönderi", visibility: "public" });
    const keep = await service.createPost(AUTHOR, { caption: "kalan gönderi", visibility: "public" });
    const { reportId } = await service.reportContent(VIEWER, { targetType: "post", targetId: post.id, reason: "spam" });

    const listed = await service.listReports(MODERATOR, "pending");
    expect(listed.items.map((r) => r.id)).toContain(reportId);

    const result = await service.resolveReport(MODERATOR, reportId, "hide");
    expect(result.report.status).toBe("hidden");

    await expect(service.getPost(VIEWER, post.id)).rejects.toSatisfy(
      (err: unknown) => isServiceError(err) && err.statusCode === 404
    );
    await expect(service.getPost(AUTHOR, post.id)).rejects.toSatisfy(
      (err: unknown) => isServiceError(err) && err.statusCode === 404
    );
    for (const page of [
      await service.getTimelineFeed(VIEWER),
      await service.getDiscoveryFeed(VIEWER),
      await service.getDiscoveryFeed(""),
      await service.getUserPosts(VIEWER, AUTHOR),
      await service.getTimelineFeed(AUTHOR),
    ]) {
      expect(page.items.some((p) => p.id === post.id)).toBe(false);
      expect(page.items.some((p) => p.id === keep.id)).toBe(true);
    }

    const audit = await repos.moderation.listActions({ targetType: "post", targetId: post.id });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "hide", moderatorUserId: MODERATOR, reportId });
    expect((await repos.reports.findById(reportId))?.status).toBe("hidden");
  });

  it("a hidden comment is excluded from comment reads", async () => {
    const post = await service.createPost(AUTHOR, { caption: "yorumlu gönderi", visibility: "public" });
    const bad = await service.createComment(VIEWER, post.id, { text: "kaba yorum" });
    const good = await service.createComment(VIEWER, post.id, { text: "nazik yorum" });
    const { reportId } = await service.reportContent(AUTHOR, { targetType: "comment", targetId: bad.id, reason: "harassment" });
    await service.resolveReport(MODERATOR, reportId, "hide");

    const comments = await service.getComments(AUTHOR, post.id);
    expect(comments.items.map((c) => c.id)).toEqual([good.id]);
  });

  it("hide on a report whose content no longer exists → 404 and the report stays pending (rolled back)", async () => {
    const post = await service.createPost(AUTHOR, { caption: "silinecek", visibility: "public" });
    const { reportId } = await service.reportContent(VIEWER, { targetType: "post", targetId: post.id, reason: "spam" });
    await service.deletePost(AUTHOR, post.id);
    await expect(service.resolveReport(MODERATOR, reportId, "hide")).rejects.toSatisfy(
      (err: unknown) => isServiceError(err) && err.statusCode === 404
    );
    expect((await repos.reports.findById(reportId))?.status).toBe("pending");
    expect(await repos.moderation.listActions({ targetType: "post", targetId: post.id })).toHaveLength(0);
  });
});
