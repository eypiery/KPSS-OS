/**
 * W11-S tests (2) and (3) over HTTP (WAVE11_EXECUTION_BRIEF §4 "W11-S"; D-W11-4):
 * - (2) non-moderator `GET /v1/moderation/reports` → 403; moderator → 200 with the report;
 * - (3) resolve `hide` → the post is absent from the feed and from `GET /v1/posts/:id` for other users, plus exactly
 *   one audit row.
 * Authz is a Social-owned moderator row only (granted here through the repository, as the operator CLI does).
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import type { SocialPostDto } from "@kpss/contracts";
import { createSocialApp, type SocialAppInstance } from "../app.js";
import { createInMemorySocialRepositories } from "../adapters/in-memory-social-repository.js";
import type { SocialRepositories, SocialReportRecord } from "../domain/ports.js";

const AUTHOR = { id: "b1111111-0000-4000-8000-0000000000b1", token: "w11s-author-token" };
const REPORTER = { id: "b2222222-0000-4000-8000-0000000000b2", token: "w11s-reporter-token" };
const MODERATOR = { id: "b3333333-0000-4000-8000-0000000000b3", token: "w11s-moderator-token" };

describe("W11-S moderation routes", () => {
  let app: SocialAppInstance;
  let repos: SocialRepositories;
  let baseUrl: string;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test-local JSON probe of several response shapes
  type Json = any;

  async function call(method: string, path: string, token?: string, body?: unknown): Promise<{ status: number; json: Json }> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, json: text ? JSON.parse(text) : undefined };
  }

  beforeAll(async () => {
    const verifier = new TestTokenVerifier();
    for (const u of [AUTHOR, REPORTER, MODERATOR]) {
      verifier.registerMockToken(u.token, { sub: u.id, email: `${u.token}@kpss.test`, role: "authenticated" });
    }
    repos = createInMemorySocialRepositories();
    app = createSocialApp({ config: { port: 0, environment: "test" }, verifier, repositories: repos });
    const { port } = await app.server.listen(0);
    baseUrl = `http://127.0.0.1:${port}`;
    await repos.moderation.grantModerator(MODERATOR.id, "w11s-test-operator");
  });

  afterAll(async () => {
    await app.close();
  });

  it("(2) unauthenticated → 401; non-moderator → 403; moderator → 200 with the pending report", async () => {
    const post = (await call("POST", "/v1/posts", AUTHOR.token, { caption: "raporlanacak", visibility: "public" })).json as SocialPostDto;
    const report = await call("POST", "/v1/reports", REPORTER.token, { targetType: "post", targetId: post.id, reason: "spam" });
    expect(report.status).toBe(200);
    const reportId = report.json.reportId as string;

    expect((await call("GET", "/v1/moderation/reports?status=pending")).status).toBe(401);
    expect((await call("GET", "/v1/moderation/reports?status=pending", REPORTER.token)).status).toBe(403);
    expect((await call("GET", "/v1/moderation/reports?status=pending", AUTHOR.token)).status).toBe(403);

    const listed = await call("GET", "/v1/moderation/reports?status=pending", MODERATOR.token);
    expect(listed.status).toBe(200);
    const items = listed.json.items as SocialReportRecord[];
    const found = items.find((r) => r.id === reportId);
    expect(found).toBeDefined();
    expect(found?.targetType).toBe("post");
    expect(found?.targetId).toBe(post.id);
    expect(found?.reporterUserId).toBe(REPORTER.id);

    expect((await call("GET", "/v1/moderation/reports?status=bogus", MODERATOR.token)).status).toBe(400);
    expect((await call("POST", `/v1/moderation/reports/${reportId}/resolve`, REPORTER.token, { action: "hide" })).status).toBe(403);
  });

  it("(3) resolve hide → absent from the feed and from GET /v1/posts/:id for other users; exactly one audit row", async () => {
    const post = (await call("POST", "/v1/posts", AUTHOR.token, { caption: "gizlenecek", visibility: "public" })).json as SocialPostDto;
    const report = await call("POST", "/v1/reports", REPORTER.token, { targetType: "post", targetId: post.id, reason: "spam" });
    const reportId = report.json.reportId as string;

    // Visible before moderation.
    expect((await call("GET", `/v1/posts/${post.id}`, REPORTER.token)).status).toBe(200);
    const feedBefore = await call("GET", "/v1/feed", REPORTER.token);
    expect((feedBefore.json.items as SocialPostDto[]).some((p) => p.id === post.id)).toBe(true);

    const resolved = await call("POST", `/v1/moderation/reports/${reportId}/resolve`, MODERATOR.token, { action: "hide" });
    expect(resolved.status).toBe(200);
    expect(resolved.json.report.status).toBe("hidden");
    expect(resolved.json.action.action).toBe("hide");
    expect(resolved.json.action.moderatorUserId).toBe(MODERATOR.id);

    expect((await call("GET", `/v1/posts/${post.id}`, REPORTER.token)).status).toBe(404);
    expect((await call("GET", `/v1/posts/${post.id}`)).status).toBe(404);
    const feedAfter = await call("GET", "/v1/feed", REPORTER.token);
    expect((feedAfter.json.items as SocialPostDto[]).some((p) => p.id === post.id)).toBe(false);
    const discovery = await call("GET", "/v1/feed/discovery", REPORTER.token);
    expect((discovery.json.items as SocialPostDto[]).some((p) => p.id === post.id)).toBe(false);
    const profileFeed = await call("GET", `/v1/feed/users/${AUTHOR.id}`, REPORTER.token);
    expect((profileFeed.json.items as SocialPostDto[]).some((p) => p.id === post.id)).toBe(false);

    const audit = await repos.moderation.listActions({ targetType: "post", targetId: post.id });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "hide", moderatorUserId: MODERATOR.id, reportId });

    // A second resolve is a conflict and writes no second audit row.
    const again = await call("POST", `/v1/moderation/reports/${reportId}/resolve`, MODERATOR.token, { action: "dismiss" });
    expect(again.status).toBe(409);
    expect(await repos.moderation.listActions({ targetType: "post", targetId: post.id })).toHaveLength(1);
  });

  it("resolve dismiss closes the report without hiding; bad action → 400; unknown report → 404; profile hide → 400", async () => {
    const post = (await call("POST", "/v1/posts", AUTHOR.token, { caption: "kalacak", visibility: "public" })).json as SocialPostDto;
    const report = await call("POST", "/v1/reports", REPORTER.token, { targetType: "post", targetId: post.id, reason: "spam" });
    const reportId = report.json.reportId as string;

    expect((await call("POST", `/v1/moderation/reports/${reportId}/resolve`, MODERATOR.token, { action: "delete" })).status).toBe(400);
    expect(
      (await call("POST", "/v1/moderation/reports/c9999999-0000-4000-8000-000000000099/resolve", MODERATOR.token, { action: "dismiss" })).status
    ).toBe(404);

    const dismissed = await call("POST", `/v1/moderation/reports/${reportId}/resolve`, MODERATOR.token, { action: "dismiss" });
    expect(dismissed.status).toBe(200);
    expect(dismissed.json.report.status).toBe("dismissed");
    expect((await call("GET", `/v1/posts/${post.id}`, REPORTER.token)).status).toBe(200);

    const profileReport = await call("POST", "/v1/reports", REPORTER.token, { targetType: "profile", targetId: AUTHOR.id, reason: "spam" });
    const hideProfile = await call("POST", `/v1/moderation/reports/${profileReport.json.reportId}/resolve`, MODERATOR.token, { action: "hide" });
    expect(hideProfile.status).toBe(400);
    // The failed resolve left the report pending and wrote no audit row.
    const pending = (await call("GET", "/v1/moderation/reports?status=pending", MODERATOR.token)).json.items as SocialReportRecord[];
    expect(pending.some((r) => r.id === profileReport.json.reportId)).toBe(true);
    expect(await repos.moderation.listActions({ targetType: "profile", targetId: AUTHOR.id })).toHaveLength(0);
  });

  it("a hidden comment is excluded from comment reads", async () => {
    const post = (await call("POST", "/v1/posts", AUTHOR.token, { caption: "yorumlu", visibility: "public" })).json as SocialPostDto;
    const comment = await call("POST", `/v1/posts/${post.id}/comments`, REPORTER.token, { text: "kaba yorum" });
    expect(comment.status).toBe(200);
    const report = await call("POST", "/v1/reports", AUTHOR.token, { targetType: "comment", targetId: comment.json.id, reason: "harassment" });
    const resolved = await call("POST", `/v1/moderation/reports/${report.json.reportId}/resolve`, MODERATOR.token, { action: "hide" });
    expect(resolved.status).toBe(200);

    const comments = await call("GET", `/v1/posts/${post.id}/comments`, AUTHOR.token);
    expect(comments.status).toBe(200);
    expect((comments.json.items as { id: string }[]).some((c) => c.id === comment.json.id)).toBe(false);
  });
});
