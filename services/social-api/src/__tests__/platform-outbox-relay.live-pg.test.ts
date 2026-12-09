/**
 * W11-R live PostgreSQL 17 proofs of the social-api → `platform_event_backbone` relay (WAVE11_EXECUTION_BRIEF §4 W11-R
 * tests (2), (3), (7); §3.1 item 7):
 *
 *   W11_LIVE_PG_REQUIRED=1 W11_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run services/social-api/src/__tests__/platform-outbox-relay.live-pg.test.ts
 *
 * - (2) 3 outbox rows (a real comment, like and follow through the Postgres adapter) → 3 backbone rows with matching
 *   `eventId` (stored as jsonb objects); a re-run publishes 0;
 * - (3) a crash after publish and before mark → ALREADY_PRESENT on the next pass, exactly 1 backbone row, row marked;
 * - (7) the relay loop runs against a DOWN backbone while 10 comments commit concurrently: every comment commits, every
 *   outbox row stays pending; after recovery each is published exactly once.
 *
 * Two scratch databases (social, backbone), real postgres.js. Never PGlite. With `W11_LIVE_PG_REQUIRED` unset the
 * describe is skipped (not evidence); with it set, a missing URL or an unreachable server FAILS in `beforeAll`.
 */

import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { W11_LIVE_PG_REQUIRED, createSocialScratchDatabase, type SocialScratchDatabase } from "./support/w11-live-pg.js";
import { createBackboneScratchDatabase, type BackboneScratchDatabase } from "./support/platform-backbone-ddl.js";
import { StandaloneSocialService } from "../domain/social-service.js";
import { createPostgresSocialRepositories } from "../adapters/postgres-social-repository.js";
import { runSocialRelayLoop, socialRelayDrainOnce } from "../events/social-outbox-relay.js";

const AUTHOR = "d1111111-0000-4000-8000-0000000000d1";
const ACTOR = "d2222222-0000-4000-8000-0000000000d2";

describe.skipIf(!W11_LIVE_PG_REQUIRED)("W11-R social relay (live PostgreSQL 17)", () => {
  let social: SocialScratchDatabase;
  let backbone: BackboneScratchDatabase;
  let service: StandaloneSocialService;

  beforeAll(async () => {
    social = await createSocialScratchDatabase("w11r_social", 20);
    backbone = await createBackboneScratchDatabase("w11r_social_bb", 10);
    service = new StandaloneSocialService(createPostgresSocialRepositories(social.sql));
    await service.updateProfile(AUTHOR, { displayName: "Yazar" });
    await service.updateProfile(ACTOR, { displayName: "Aktor" });
  }, 60_000);

  afterAll(async () => {
    if (social) await social.drop();
    if (backbone) await backbone.drop();
  });

  beforeEach(async () => {
    await social.sql`UPDATE social_outbox SET published_at = NOW() WHERE published_at IS NULL`;
    await backbone.sql`DELETE FROM platform_event_backbone`;
  });

  async function pendingIds(): Promise<string[]> {
    const rows = await social.sql<{ event_id: string }[]>`
      SELECT event_id::text AS event_id FROM social_outbox WHERE published_at IS NULL ORDER BY event_id
    `;
    return rows.map((r) => r.event_id);
  }

  async function backboneIds(): Promise<string[]> {
    const rows = await backbone.sql<{ event_id: string }[]>`SELECT event_id::text AS event_id FROM platform_event_backbone ORDER BY event_id`;
    return rows.map((r) => r.event_id);
  }

  it("(2) comment + like + follow → 3 backbone rows with matching eventId (jsonb objects); a re-run publishes 0", async () => {
    const post = await service.createPost(AUTHOR, { caption: "canlı", visibility: "public" });
    await service.createComment(ACTOR, post.id, { text: "yorum" });
    await service.likePost(ACTOR, post.id);
    await service.followUser(ACTOR, AUTHOR);
    const pending = await pendingIds();
    expect(pending).toHaveLength(3);

    expect(await socialRelayDrainOnce(social.sql, backbone.sql)).toMatchObject({ claimed: 3, published: 3, marked: 3 });
    expect(await backboneIds()).toEqual(pending);
    const types = await backbone.sql<{ t: string }[]>`SELECT DISTINCT jsonb_typeof(envelope) AS t FROM platform_event_backbone`;
    expect(types.map((r) => r.t)).toEqual(["object"]);
    expect(await socialRelayDrainOnce(social.sql, backbone.sql)).toMatchObject({ claimed: 0, published: 0 });
    expect(await backboneIds()).toHaveLength(3);
  });

  it("(3) a crash after publish and before mark → ALREADY_PRESENT, exactly 1 backbone row, the row marked", async () => {
    const post = await service.createPost(AUTHOR, { caption: "çökme", visibility: "public" });
    await service.createComment(ACTOR, post.id, { text: "tekrar" });
    const [eventId] = await pendingIds();
    await expect(
      socialRelayDrainOnce(social.sql, backbone.sql, {
        hooks: {
          afterPublish: () => {
            throw new Error("injected crash");
          },
        },
      }),
    ).rejects.toThrow(/injected crash/);
    expect(await backboneIds()).toEqual([eventId]);
    expect(await socialRelayDrainOnce(social.sql, backbone.sql)).toMatchObject({ claimed: 1, alreadyPresent: 1, marked: 1 });
    expect(await backboneIds()).toEqual([eventId]);
    expect(await pendingIds()).toEqual([]);
  });

  it("(7) the relay loop fails against a down backbone while 10 comments commit; after recovery each is published once", async () => {
    const post = await service.createPost(AUTHOR, { caption: "omurga yok", visibility: "public" });
    const down = postgres("postgres://u:p@127.0.0.1:1/kpss_platform_backbone_down", { max: 1, connect_timeout: 2, onnotice: () => undefined });
    const controller = new AbortController();
    let failedPasses = 0;
    const loop = runSocialRelayLoop(social.sql, down, {
      signal: controller.signal,
      idleSleepMs: 20,
      failureSleepMs: 20,
      logger: { info: () => undefined, warn: () => undefined, error: () => void (failedPasses += 1) },
    });
    try {
      const comments = await Promise.all(
        Array.from({ length: 10 }, (_, i) => service.createComment(ACTOR, post.id, { text: `kapalıyken ${i}` })),
      );
      const deadline = Date.now() + 20_000;
      while (failedPasses < 2 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
      expect(failedPasses).toBeGreaterThanOrEqual(2);

      const [persisted] = await social.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM social_post_comments WHERE post_id = ${post.id}::uuid
      `;
      expect(persisted!.n).toBe(10);
      expect(comments).toHaveLength(10);
      expect(await pendingIds()).toHaveLength(10);
    } finally {
      controller.abort();
      const summary = await loop;
      expect(summary.published).toBe(0);
      await down.end({ timeout: 1 });
    }

    const pending = await pendingIds();
    expect(await socialRelayDrainOnce(social.sql, backbone.sql)).toMatchObject({ claimed: 10, published: 10, marked: 10 });
    expect(await backboneIds()).toEqual(pending);
    expect(await pendingIds()).toEqual([]);
  });
});
