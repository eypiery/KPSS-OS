/**
 * W11-S live PostgreSQL 17 proofs (WAVE11_EXECUTION_BRIEF §4 "W11-S", test (5); §3.1 item 7):
 *
 *   W11_LIVE_PG_REQUIRED=1 W11_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run services/social-api/src/__tests__/social-tx.live-pg.test.ts
 *
 * - (5) an injected outbox-insert failure on comment (a real BEFORE INSERT trigger on `social_outbox`) → no comment,
 *   no inbox row, no outbox row, counter unchanged; follow / like likewise;
 * - the 8 192-byte `social_outbox` CHECK is enforced by the database;
 * - concurrency: duplicate pending reports dedup to one row; concurrent likes write one like + one outbox row;
 *   concurrent resolves close the report once with one audit row;
 * - the operator CLI grants / revokes on a real local database and audits each change.
 *
 * Never PGlite. With `W11_LIVE_PG_REQUIRED` unset the describe is skipped (not evidence); with it set, a missing URL
 * or an unreachable server FAILS in `beforeAll`.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { isServiceError, validateNotificationCreatedV1Event, type NotificationCreatedV1Event } from "@kpss/contracts";
import { StandaloneSocialService } from "../domain/social-service.js";
import { createPostgresSocialRepositories } from "../adapters/postgres-social-repository.js";
import { MODERATOR_CLI_EXIT, runModeratorCli } from "../cli/moderator.js";
import { runSocialMigrations } from "../db/migrate.js";
import { W11_LIVE_PG_REQUIRED, createSocialScratchDatabase, type SocialScratchDatabase } from "./support/w11-live-pg.js";
import type { SocialRepositories } from "../domain/ports.js";

const AUTHOR = "aa111111-0000-4000-8000-0000000000a1";
const ACTOR = "aa222222-0000-4000-8000-0000000000a2";
const MODERATOR = "aa333333-0000-4000-8000-0000000000a3";
const REPORTERS = Array.from({ length: 10 }, (_, i) => `aa44${String(i).padStart(4, "0")}-0000-4000-8000-0000000000b${i}`);

describe.skipIf(!W11_LIVE_PG_REQUIRED)("W11-S social transactions (live PostgreSQL 17)", () => {
  let db: SocialScratchDatabase;
  let repos: SocialRepositories;
  let service: StandaloneSocialService;

  beforeAll(async () => {
    db = await createSocialScratchDatabase("w11s_social", 30);
    repos = createPostgresSocialRepositories(db.sql);
    service = new StandaloneSocialService(repos);
    await service.updateProfile(AUTHOR, { displayName: "Yazar" });
    await service.updateProfile(ACTOR, { displayName: "Aktör" });
  }, 60_000);

  afterAll(async () => {
    if (db) await db.drop();
  });

  async function counts(postId: string) {
    const [row] = await db.sql`
      SELECT
        (SELECT COUNT(*)::int FROM social_post_comments WHERE post_id = ${postId}::uuid) AS comments,
        (SELECT COUNT(*)::int FROM social_notifications WHERE user_id = ${AUTHOR}::uuid) AS inbox,
        (SELECT COUNT(*)::int FROM social_outbox) AS outbox,
        (SELECT comments_count FROM social_posts WHERE id = ${postId}::uuid) AS comments_count,
        (SELECT likes_count FROM social_posts WHERE id = ${postId}::uuid) AS likes_count,
        (SELECT COUNT(*)::int FROM social_post_likes WHERE post_id = ${postId}::uuid) AS likes,
        (SELECT COUNT(*)::int FROM social_follows WHERE following_user_id = ${AUTHOR}::uuid) AS follows,
        (SELECT followers_count FROM social_profiles WHERE user_id = ${AUTHOR}::uuid) AS followers_count
    `;
    return row as Record<string, number>;
  }

  it("(5) an outbox-insert failure (real trigger) on comment, like and follow rolls back every write of the action", async () => {
    const post = await service.createPost(AUTHOR, { caption: "canlı pg", visibility: "public" });
    const before = await counts(post.id);

    await db.sql.unsafe(`
      CREATE FUNCTION w11s_fail_outbox() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'w11s injected outbox failure'; END $$;
      CREATE TRIGGER w11s_fail_outbox BEFORE INSERT ON social_outbox FOR EACH ROW EXECUTE FUNCTION w11s_fail_outbox();
    `);
    try {
      await expect(service.createComment(ACTOR, post.id, { text: "geri alınacak" })).rejects.toThrow(/w11s injected outbox failure/);
      await expect(service.likePost(ACTOR, post.id)).rejects.toThrow(/w11s injected outbox failure/);
      await expect(service.followUser(ACTOR, AUTHOR)).rejects.toThrow(/w11s injected outbox failure/);
    } finally {
      await db.sql.unsafe(`DROP TRIGGER w11s_fail_outbox ON social_outbox; DROP FUNCTION w11s_fail_outbox();`);
    }
    expect(await counts(post.id)).toEqual(before);
    expect(before).toMatchObject({ comments: 0, inbox: 0, outbox: 0, comments_count: 0, likes: 0, follows: 0 });

    // With the trigger gone the same actions commit together with exactly one outbox row each.
    const comment = await service.createComment(ACTOR, post.id, { text: "kalıcı" });
    await service.likePost(ACTOR, post.id);
    await service.followUser(ACTOR, AUTHOR);
    const after = await counts(post.id);
    expect(after).toMatchObject({ comments: 1, inbox: 3, outbox: 3, comments_count: 1, likes: 1, likes_count: 1, follows: 1, followers_count: 1 });

    const rows = await db.sql<{ envelope: NotificationCreatedV1Event; aggregate_id: string }[]>`
      SELECT envelope, aggregate_id FROM social_outbox ORDER BY created_at ASC, id ASC
    `;
    expect(rows.map((r) => r.envelope.payload.kind).sort()).toEqual(["social.comment", "social.follow", "social.like"]);
    rows.forEach((r) => expect(validateNotificationCreatedV1Event(r.envelope)).toBe(true));
    expect(rows.find((r) => r.envelope.payload.kind === "social.comment")?.aggregate_id).toBe(comment.id);
  });

  it("the social migrations (incl. W11-S) re-run idempotently on a migrated database", async () => {
    await runSocialMigrations(db.sql);
    await runSocialMigrations(db.sql);
    const tables = await db.sql<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name IN ('social_moderators', 'social_moderation_actions', 'social_outbox')
      ORDER BY table_name
    `;
    expect(tables.map((t) => t.table_name)).toEqual(["social_moderation_actions", "social_moderators", "social_outbox"]);
    const hiddenCols = await db.sql`
      SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'hidden_at' ORDER BY table_name
    `;
    expect(hiddenCols.map((c) => c.table_name)).toEqual(["social_post_comments", "social_posts"]);
  });

  it("the database enforces the 8 192-byte social_outbox envelope CHECK", async () => {
    await expect(
      db.sql`
        INSERT INTO social_outbox (id, event_id, event_type, aggregate_id, envelope)
        VALUES (gen_random_uuid(), gen_random_uuid(), 'notification.created', 'k',
                ${db.sql.json({ pad: Array.from({ length: 4000 }, (_, i) => `${i}-${Math.random()}`).join("|") })})
      `
    ).rejects.toThrow(/chk_social_outbox_envelope_size/);
  });

  it("10 concurrent duplicate reports by one reporter → one pending row, one id", async () => {
    const post = await service.createPost(AUTHOR, { caption: "çok rapor", visibility: "public" });
    const results = await Promise.all(
      Array.from({ length: 10 }, () => service.reportContent(ACTOR, { targetType: "post", targetId: post.id, reason: "spam" }))
    );
    expect(new Set(results.map((r) => r.reportId)).size).toBe(1);
    const [{ n }] = await db.sql`
      SELECT COUNT(*)::int AS n FROM social_reports WHERE target_id = ${post.id} AND reporter_user_id = ${ACTOR}::uuid
    `;
    expect(n).toBe(1);
  });

  it("10 concurrent likes by one user → one like, likes_count 1, one inbox row, one outbox row", async () => {
    const post = await service.createPost(AUTHOR, { caption: "çok beğeni", visibility: "public" });
    const outboxBefore = (await db.sql`SELECT COUNT(*)::int AS n FROM social_outbox`)[0].n as number;
    const results = await Promise.all(Array.from({ length: 10 }, () => service.likePost(ACTOR, post.id)));
    expect(results.filter(Boolean)).toHaveLength(1);
    const [row] = await db.sql`
      SELECT
        (SELECT COUNT(*)::int FROM social_post_likes WHERE post_id = ${post.id}::uuid) AS likes,
        (SELECT likes_count FROM social_posts WHERE id = ${post.id}::uuid) AS likes_count,
        (SELECT COUNT(*)::int FROM social_notifications WHERE post_id = ${post.id}::uuid AND type = 'like') AS inbox,
        (SELECT COUNT(*)::int FROM social_outbox) AS outbox
    `;
    expect(row).toMatchObject({ likes: 1, likes_count: 1, inbox: 1, outbox: outboxBefore + 1 });
  });

  it("5 concurrent resolves of one report → one success, four 409s, one audit row; distinct reporters get distinct reports", async () => {
    expect(await repos.moderation.grantModerator(MODERATOR, "live-operator")).toBe(true);
    const post = await service.createPost(AUTHOR, { caption: "gizlenecek", visibility: "public" });
    const reportIds = await Promise.all(
      REPORTERS.map((r) => service.reportContent(r, { targetType: "post", targetId: post.id, reason: "spam" }).then((x) => x.reportId))
    );
    expect(new Set(reportIds).size).toBe(REPORTERS.length);

    const outcomes = await Promise.allSettled(Array.from({ length: 5 }, () => service.resolveReport(MODERATOR, reportIds[0], "hide")));
    const ok = outcomes.filter((o) => o.status === "fulfilled");
    const conflicts = outcomes.filter(
      (o) => o.status === "rejected" && isServiceError(o.reason) && o.reason.statusCode === 409
    );
    expect(ok).toHaveLength(1);
    expect(conflicts).toHaveLength(4);

    const [{ n }] = await db.sql`SELECT COUNT(*)::int AS n FROM social_moderation_actions WHERE report_id = ${reportIds[0]}::uuid`;
    expect(n).toBe(1);
    const [{ hidden }] = await db.sql`SELECT hidden_at IS NOT NULL AS hidden FROM social_posts WHERE id = ${post.id}::uuid`;
    expect(hidden).toBe(true);
    await expect(service.getPost(ACTOR, post.id)).rejects.toSatisfy((e: unknown) => isServiceError(e) && e.statusCode === 404);
  });

  it("mutual follows at the same time (A→B ‖ B→A, 25 rounds) never deadlock and keep both counters exact", async () => {
    const rounds = 25;
    const failures: unknown[] = [];
    for (let i = 0; i < rounds; i++) {
      // Alternate which id sorts first so both lock orders of the old code would be exercised.
      const a = `a${String(i).padStart(7, "0")}-0000-4000-8000-0000000000ab`;
      const b = `b${String(i).padStart(7, "0")}-0000-4000-8000-0000000000ab`;
      const [first, second] = i % 2 === 0 ? [a, b] : [b, a];
      await service.updateProfile(first, { displayName: `F${i}` });
      await service.updateProfile(second, { displayName: `S${i}` });
      const outcomes = await Promise.allSettled([service.followUser(first, second), service.followUser(second, first)]);
      for (const o of outcomes) if (o.status === "rejected") failures.push((o.reason as { code?: string })?.code ?? o.reason);
      const rows = await db.sql<{ user_id: string; followers_count: number; following_count: number }[]>`
        SELECT user_id::text, followers_count, following_count FROM social_profiles
        WHERE user_id IN (${first}::uuid, ${second}::uuid)
      `;
      expect(rows).toHaveLength(2);
      rows.forEach((r) => expect([r.followers_count, r.following_count]).toEqual([1, 1]));
    }
    expect(failures).toEqual([]);
  });

  it("the operator CLI grants and revokes on a real local database and audits each change", async () => {
    const target = "aa555555-0000-4000-8000-0000000000a5";
    const env = { SOCIAL_DATABASE_URL: db.url };
    const quiet = { out: () => undefined, err: () => undefined };
    expect(await runModeratorCli({ argv: ["grant", target, "--operator", "live-cli"], env, ...quiet })).toBe(MODERATOR_CLI_EXIT.OK);
    expect(await repos.moderation.isModerator(target)).toBe(true);
    expect(await runModeratorCli({ argv: ["revoke", target, "--operator", "live-cli"], env, ...quiet })).toBe(MODERATOR_CLI_EXIT.OK);
    expect(await repos.moderation.isModerator(target)).toBe(false);
    const audit = await db.sql`
      SELECT action, operator, moderator_user_id FROM social_moderation_actions
      WHERE target_type = 'moderator' AND target_id = ${target} ORDER BY created_at ASC, id ASC
    `;
    expect(audit.map((a) => [a.action, a.operator, a.moderator_user_id])).toEqual([
      ["grant", "live-cli", null],
      ["revoke", "live-cli", null],
    ]);
  });
});
