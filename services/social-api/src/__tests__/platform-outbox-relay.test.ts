/**
 * W11-R — the social-api → `platform_event_backbone` relay, default vitest lane (WAVE11_EXECUTION_BRIEF §4 W11-R):
 *
 *  - the config reader is off by default and fails closed on a typo, a missing / non-postgres / same-database URL;
 *  - (1) disabled → no backbone connection is opened (connection-factory spy), the Social DB is not touched and no row
 *    changes;
 *  - the outbox rows written by real comments / likes / follows (the Postgres adapter) reach the backbone with matching
 *    `eventId`; a re-run publishes 0;
 *  - (3) a crash after the publish and before the mark (injected) → the next pass gets ALREADY_PRESENT, the backbone
 *    still holds exactly 1 row per `eventId` and the outbox row is marked; a conflicting envelope under the same
 *    `eventId` fails closed and is never marked;
 *  - (7) backbone down → the social comment transaction still commits; the outbox row stays pending; after recovery the
 *    relay publishes it exactly once.
 *
 * Runs on `test-pg-helper.ts` (a live Social DB when configured, else the embedded engine). Real postgres.js + PG17 and
 * a relay failing concurrently with comments: `platform-outbox-relay.live-pg.test.ts`.
 */

import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestSocialDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { ensurePlatformBackboneSchema } from "./support/platform-backbone-ddl.js";
import { StandaloneSocialService } from "../domain/social-service.js";
import { createPostgresSocialRepositories } from "../adapters/postgres-social-repository.js";
import {
  SocialPlatformRelayConfigError,
  isSocialPlatformRelayEnabled,
  resolveSocialPlatformRelayConfig,
} from "../events/platform-relay-config.js";
import { preparePlatformEnvelope } from "../events/platform-backbone-publisher.js";
import { checkSocialOutboxRow, runSocialRelayIfEnabled, socialRelayDrainOnce } from "../events/social-outbox-relay.js";

const BACKBONE_URL = "postgres://u:p@127.0.0.1:5432/kpss_platform_backbone";
const SOCIAL_URL = "postgres://u:p@127.0.0.1:5432/kpss_social";

describe("W11-R social relay config (off by default, fail closed)", () => {
  it("unset, empty, 0 and false disable without reading the URL", () => {
    for (const enabled of [undefined, "", "0", "false"]) {
      expect(resolveSocialPlatformRelayConfig(SOCIAL_URL, { enabled, platformBackboneDatabaseUrl: "::" })).toEqual({ enabled: false });
    }
  });

  it("1 and true enable with a distinct postgres URL; a typo is refused", () => {
    expect(resolveSocialPlatformRelayConfig(SOCIAL_URL, { enabled: "1", platformBackboneDatabaseUrl: BACKBONE_URL })).toEqual({
      enabled: true,
      platformBackboneDatabaseUrl: BACKBONE_URL,
    });
    expect(resolveSocialPlatformRelayConfig(SOCIAL_URL, { enabled: "true", platformBackboneDatabaseUrl: BACKBONE_URL }).enabled).toBe(true);
    for (const raw of ["yes", "on", "TRUE", "1 1"]) expect(() => isSocialPlatformRelayEnabled(raw)).toThrow(SocialPlatformRelayConfigError);
  });

  it("enabled with a missing, non-postgres or same-database URL fails closed without echoing the value", () => {
    const cases: Array<[string | undefined, RegExp]> = [
      [undefined, /is not set/],
      ["http://u:secret-value@h/db", /scheme must be postgres/],
      ["postgresql://u:secret-value@elsewhere/kpss_social", /distinct from the Social database/],
    ];
    for (const [url, message] of cases) {
      expect(() => resolveSocialPlatformRelayConfig(SOCIAL_URL, { enabled: "1", platformBackboneDatabaseUrl: url })).toThrow(message);
      try {
        resolveSocialPlatformRelayConfig(SOCIAL_URL, { enabled: "1", platformBackboneDatabaseUrl: url });
      } catch (err) {
        expect((err as Error).message).not.toContain("secret-value");
      }
    }
  });

  it("(1) disabled: runSocialRelayIfEnabled returns null and calls neither connection factory", async () => {
    const getSocialSql = vi.fn((): postgres.Sql => {
      throw new Error("must not open the Social DB");
    });
    const connect = vi.fn((): postgres.Sql => {
      throw new Error("must not open the backbone");
    });
    const config = resolveSocialPlatformRelayConfig(SOCIAL_URL, { enabled: undefined, platformBackboneDatabaseUrl: BACKBONE_URL });
    await expect(runSocialRelayIfEnabled(config, { getSocialSql, connect, signal: new AbortController().signal })).resolves.toBeNull();
    expect(getSocialSql).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });
});

describe("W11-R social relay passes (embedded or live Social DB)", () => {
  const AUTHOR = "c1111111-0000-4000-8000-0000000000c1";
  const ACTOR = "c2222222-0000-4000-8000-0000000000c2";
  let social: TestPostgresInstance;
  let backbone: TestPostgresInstance;
  let service: StandaloneSocialService;

  beforeAll(async () => {
    social = await createTestSocialDatabase();
    // A second, separate database for the backbone table (the social schema in it is unused).
    backbone = await createTestSocialDatabase();
    await ensurePlatformBackboneSchema(backbone.sql);
    service = new StandaloneSocialService(createPostgresSocialRepositories(social.sql));
    await service.updateProfile(AUTHOR, { displayName: "Yazar" });
    await service.updateProfile(ACTOR, { displayName: "Aktor" });
  }, 60_000);

  afterAll(async () => {
    await social?.close();
    await backbone?.close();
  });

  beforeEach(async () => {
    await social.sql`UPDATE social_outbox SET published_at = NOW() WHERE published_at IS NULL`;
    await backbone.sql`DELETE FROM platform_event_backbone`;
  });

  async function pendingIds(): Promise<string[]> {
    const rows = await social.sql<{ event_id: string }[]>`
      SELECT event_id::text AS event_id FROM social_outbox WHERE published_at IS NULL ORDER BY created_at, id
    `;
    return rows.map((r) => r.event_id);
  }

  async function backboneIds(): Promise<string[]> {
    const rows = await backbone.sql<{ event_id: string }[]>`SELECT event_id::text AS event_id FROM platform_event_backbone ORDER BY event_id`;
    return rows.map((r) => r.event_id);
  }

  it("(1) disabled: no connection is opened and the pending outbox rows stay as they are", async () => {
    const post = await service.createPost(AUTHOR, { caption: "kapalı", visibility: "public" });
    await service.createComment(ACTOR, post.id, { text: "bekleyen" });
    const before = await pendingIds();
    expect(before).toHaveLength(1);
    const connect = vi.fn((): postgres.Sql => {
      throw new Error("must not open the backbone");
    });
    const getSocialSql = vi.fn(() => social.sql);
    await expect(runSocialRelayIfEnabled({ enabled: false }, { getSocialSql, connect, signal: new AbortController().signal })).resolves.toBeNull();
    expect(connect).not.toHaveBeenCalled();
    expect(getSocialSql).not.toHaveBeenCalled();
    expect(await pendingIds()).toEqual(before);
    expect(await backboneIds()).toEqual([]);
  });

  it("comment, like and follow outbox rows → backbone rows with matching eventId; a re-run publishes 0", async () => {
    const post = await service.createPost(AUTHOR, { caption: "yayın", visibility: "public" });
    await service.createComment(ACTOR, post.id, { text: "yorum" });
    await service.likePost(ACTOR, post.id);
    await service.followUser(ACTOR, AUTHOR);
    const pending = await pendingIds();
    expect(pending).toHaveLength(3);

    const first = await socialRelayDrainOnce(social.sql, backbone.sql);
    expect(first).toMatchObject({ claimed: 3, published: 3, marked: 3, rejected: 0, conflicts: 0, platformTransactions: 1 });
    expect(await backboneIds()).toEqual([...pending].sort());
    const kinds = await backbone.sql<{ kind: string }[]>`
      SELECT envelope->'payload'->>'kind' AS kind FROM platform_event_backbone ORDER BY kind
    `;
    expect(kinds.map((k) => k.kind)).toEqual(["social.comment", "social.follow", "social.like"]);
    expect(await pendingIds()).toEqual([]);

    const again = await socialRelayDrainOnce(social.sql, backbone.sql);
    expect(again).toMatchObject({ claimed: 0, published: 0, marked: 0 });
    expect(await backboneIds()).toHaveLength(3);
  });

  it("(3) a crash after publish and before mark → ALREADY_PRESENT, exactly 1 backbone row, the outbox row marked", async () => {
    const post = await service.createPost(AUTHOR, { caption: "çökme", visibility: "public" });
    await service.createComment(ACTOR, post.id, { text: "tekrar" });
    const [eventId] = await pendingIds();
    await expect(
      socialRelayDrainOnce(social.sql, backbone.sql, {
        hooks: {
          afterPublish: () => {
            throw new Error("injected relay crash after publish");
          },
        },
      }),
    ).rejects.toThrow(/injected relay crash/);
    expect(await backboneIds()).toEqual([eventId]);
    expect(await pendingIds()).toEqual([eventId]);

    const retry = await socialRelayDrainOnce(social.sql, backbone.sql);
    expect(retry).toMatchObject({ claimed: 1, published: 0, alreadyPresent: 1, marked: 1 });
    expect(await backboneIds()).toEqual([eventId]);
    expect(await pendingIds()).toEqual([]);
  });

  it("(3) a conflicting envelope under the same eventId fails closed and is never marked", async () => {
    const post = await service.createPost(AUTHOR, { caption: "çakışma", visibility: "public" });
    await service.createComment(ACTOR, post.id, { text: "çakışan" });
    const [eventId] = await pendingIds();
    const [row] = await social.sql<{ envelope: unknown }[]>`SELECT envelope FROM social_outbox WHERE event_id = ${eventId!}::uuid`;
    const stored = (typeof row!.envelope === "string" ? JSON.parse(row!.envelope) : row!.envelope) as Record<string, unknown>;
    const foreign = { ...stored, occurredAt: "2020-01-01T00:00:00.000Z" } as unknown as { eventId: string; type: string };
    const foreignCanonical = preparePlatformEnvelope(foreign).canonical;
    await backbone.sql`
      INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
      VALUES (${eventId!}::uuid, ${"notification.created"}, ${foreignCanonical}, ${foreignCanonical}::text::jsonb)
    `;
    const r = await socialRelayDrainOnce(social.sql, backbone.sql);
    expect(r).toMatchObject({ claimed: 1, published: 0, alreadyPresent: 0, marked: 0, conflicts: 1 });
    expect(await pendingIds()).toEqual([eventId]);
    expect(checkSocialOutboxRow({ eventId: eventId!, eventType: "game.session.completed", envelope: stored })).toMatch(/not relayed/);
  });

  it("(7) backbone down → the comment transaction still commits; the row stays pending; after recovery it is published once", async () => {
    // A backbone that refuses connections (nothing listens on port 1).
    const downBackbone = postgres(`postgres://u:p@127.0.0.1:1/kpss_platform_backbone_${randomUUID().slice(0, 8)}`, {
      max: 1,
      connect_timeout: 2,
      onnotice: () => undefined,
    });
    try {
      const post = await service.createPost(AUTHOR, { caption: "omurga yok", visibility: "public" });
      await expect(socialRelayDrainOnce(social.sql, downBackbone)).resolves.toMatchObject({ claimed: 0 });

      const comment = await service.createComment(ACTOR, post.id, { text: "omurga kapalıyken" });
      expect(comment.id).toBeTruthy();
      await expect(socialRelayDrainOnce(social.sql, downBackbone)).rejects.toThrow();

      const [persisted] = await social.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM social_post_comments WHERE id = ${comment.id}::uuid
      `;
      expect(persisted!.n).toBe(1);
      const pending = await pendingIds();
      expect(pending).toHaveLength(1);

      const recovered = await socialRelayDrainOnce(social.sql, backbone.sql);
      expect(recovered).toMatchObject({ claimed: 1, published: 1, marked: 1 });
      expect(await backboneIds()).toEqual(pending);
      expect(await pendingIds()).toEqual([]);
    } finally {
      await downBackbone.end({ timeout: 1 });
    }
  });
});
