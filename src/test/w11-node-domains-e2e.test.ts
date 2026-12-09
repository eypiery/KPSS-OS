/**
 * W11-X — the LOCAL Wave 11 cross-service end-to-end (WAVE11_EXECUTION_BRIEF §4 W11-X; §5 E1–E4, E6 aggregate half,
 * E5; §3.1 item 7). One vitest file drives the REAL service factories — `createGameApp`, `createSocialApp`,
 * `createSettingsApp`, `createNotificationsApp` — over HTTP on loopback ports, against live PostgreSQL 17 with FIVE scratch
 * databases (game, social, settings, notifications, backbone; the backbone table from X's own copy of the Spring DDL),
 * with the game/social relays and the notifications consumer run in-process by their exported loop functions and the
 * delivery worker started through `startDeliveryWorker`:
 *
 *   J1  start session → answer all → `/finish` ×2 + internal finalize replay → 1 result, 1 backbone `game.session.completed`
 *   J2  comment with `mock-email` down → commit OK → outbox → backbone → 1 record → retries → DLQ after 5; `mock-push` sent
 *   J3  backbone down during J2 → the comment still commits; after recovery exactly 1 record
 *   J4  export → import round-trips the refresh markers through `settings_refresh_schedule`; the internal refresh routes
 *       see the imported values (the C7 behaviour is unchanged by design, D-W11-16)
 *   J5  a moderator (granted by the Social operator CLI) hides a post → absent from the feed
 *
 *   W11_LIVE_PG_REQUIRED=1 W11_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run src/test/w11-node-domains-e2e.test.ts
 *
 * `W11_LIVE_PG_REQUIRED` unset → the describe is SKIPPED (evidence of nothing). With `=1` a missing URL, an unreachable
 * server or a server older than 17 FAILS in `beforeAll`. Exit: `<W11_X_EVIDENCE_DIR>/w11-e2e-report.json` (counts per
 * journey, `./w11-node-domains-e2e/report.ts`) for W11-V; without `W11_X_EVIDENCE_DIR` it goes to a temporary directory.
 * Nothing is faked: every count is read back from the services' own databases or from the in-process mock adapters.
 */

import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FinishGameSessionResponse, SettingsBackupDto, SettingsRefreshMarkersDto, SocialFeedPageDto, StartGameSessionResponse } from "@kpss/contracts";

import { runModeratorCli } from "../../services/social-api/src/cli/moderator.js";
import { createMockEmailChannel } from "../../services/notifications-api/src/channels/mock-email.js";
import { createMockPushChannel } from "../../services/notifications-api/src/channels/mock-push.js";
import { resolveNotificationsConfig } from "../../services/notifications-api/src/app-config.js";
import { startDeliveryWorker } from "../../services/notifications-api/src/worker/delivery-worker.js";
import { deliveryIdempotencyKey } from "../../services/notifications-api/src/domain/types.js";
import { openBackboneReadConnection } from "../../services/notifications-api/src/backbone/platform-backbone-reader.js";

import { W11_LIVE_PG_REQUIRED, W11XLivePg } from "./w11-node-domains-e2e/live-pg";
import {
  evaluateW11XReport,
  resolveW11XEvidenceDir,
  W11X_EXPECTED_COUNTS,
  W11XReportCollector,
  writeW11XReport,
  type W11XJourneyId,
} from "./w11-node-domains-e2e/report";
import {
  closedLoopbackPort,
  GAME_FINALIZE_CALLER,
  GAME_FINALIZE_CREDENTIAL,
  SETTINGS_REFRESH_CALLER,
  SETTINGS_REFRESH_CREDENTIAL,
  W11XStack,
} from "./w11-node-domains-e2e/stack";

const TAG = "[w11-node-domains-e2e]";
const GAME_SESSION_COMPLETED = "game.session.completed";
const NOTIFICATION_CREATED = "notification.created";

const report = new W11XReportCollector();
let pg: W11XLivePg | undefined;
let stack: W11XStack | undefined;

function s(): W11XStack {
  if (!stack) throw new Error(`${TAG} the stack did not start`);
  return stack;
}

/** Runs one journey: its counts must equal the report contract, then it is PASS; a throw marks it FAIL and rethrows. */
async function journey(id: W11XJourneyId, body: (count: (key: string, value: number) => void) => Promise<void>): Promise<void> {
  try {
    await body((key, value) => report.count(id, key, value));
    expect(report.counts(id), `${id} counts`).toEqual(W11X_EXPECTED_COUNTS[id]);
    report.pass(id);
  } catch (err) {
    report.fail(id, err);
    throw err;
  }
}

async function scalar(query: PromiseLike<ReadonlyArray<Record<string, unknown>>>): Promise<number> {
  const [row] = await query;
  return Number(row?.n ?? 0);
}

/** A postgres client to a loopback port nothing listens on: the "backbone is down" endpoint (same credentials). */
async function unreachableBackbone(backboneUrl: string): Promise<{ writer: postgres.Sql; reader: postgres.Sql }> {
  const url = new URL(backboneUrl);
  url.port = String(await closedLoopbackPort());
  const down = url.toString();
  return {
    writer: postgres(down, { max: 1, connect_timeout: 2, prepare: false, onnotice: () => undefined }),
    reader: openBackboneReadConnection(down),
  };
}

describe.skipIf(!W11_LIVE_PG_REQUIRED)("W11-X Wave 11 local end-to-end (game · social · settings · notifications · backbone)", () => {
  beforeAll(async () => {
    pg = await W11XLivePg.open();
    report.postgresServerVersion = pg.serverVersion;
    stack = await W11XStack.start(pg);
  }, 180_000);

  afterAll(async () => {
    try {
      const built = report.build();
      const file = writeW11XReport(resolveW11XEvidenceDir(), built);
      const problems = evaluateW11XReport(built);
      console.info(`${TAG} report ${file}${problems.length ? ` — not clean: ${problems.join("; ")}` : " — clean"}`);
    } finally {
      try {
        await stack?.close();
      } finally {
        await pg?.dropAll();
      }
    }
  }, 120_000);

  it("boots all four services on live PostgreSQL >= 17 with their own databases; every new runtime switch stays off by default", async () => {
    const st = s();
    expect(Number(pg!.serverVersion.split(".")[0])).toBeGreaterThanOrEqual(17);
    for (const api of [st.gameApi, st.socialApi, st.settingsApi, st.notificationsApi]) {
      const ready = await api.request<{ status: string }>("GET", "/health/ready");
      expect(ready.status, `${api.baseUrl} /health/ready`).toBe(200);
    }
    const databases = Object.values(st.db).map((d) => d.name);
    expect(new Set(databases).size).toBe(5);

    // §3.6: the delivery worker is off unless explicitly enabled (no client is even created).
    const off = startDeliveryWorker(st.notifications.config, {
      getSql: () => {
        throw new Error("the disabled worker must not open a client");
      },
      adapters: [createMockPushChannel()],
    });
    expect(off).toEqual({ started: false, reason: "disabled" });
  });

  it("J1 — start → answer all → /finish ×2 + internal finalize replay → exactly 1 result and 1 backbone game.session.completed", async () => {
    await journey("J1", async (count) => {
      const st = s();
      const user = randomUUID();
      const token = st.tokenFor(user);

      const started = await st.gameApi.request<StartGameSessionResponse>("POST", "/v1/sessions", { token, body: { scope: { mode: "karisik" } } });
      expect(started.status, JSON.stringify(started.json)).toBe(200);
      const sessionId = started.json.sessionId;
      expect(started.json.items.length).toBeGreaterThan(0);
      for (const [i, item] of started.json.items.entries()) {
        const answered = await st.gameApi.request("POST", `/v1/sessions/${sessionId}/answers`, {
          token,
          body: { itemId: item.itemId, selectedIndex: i % 2, elapsedMs: 400 + i },
        });
        expect(answered.status, JSON.stringify(answered.json)).toBe(200);
      }

      const metricsBefore = st.game.finalizeMetrics.snapshot().values;
      const first = await st.gameApi.request<FinishGameSessionResponse>("POST", `/v1/sessions/${sessionId}/finish`, { token });
      const second = await st.gameApi.request<FinishGameSessionResponse>("POST", `/v1/sessions/${sessionId}/finish`, { token });
      expect(first.status, JSON.stringify(first.json)).toBe(200);
      expect(second.status).toBe(200);
      expect(second.json).toEqual(first.json);
      expect(first.json.status).toBe("completed");
      count("userFinishCalls", 2);

      // The internal command replays the SAME evidence (the stored answers in repository order: answered_at, item_id).
      const stored = await st.db.game.sql<Array<{ item_id: string; selected_index: number | null; elapsed_ms: number }>>`
        SELECT item_id, selected_index, elapsed_ms FROM game_answers WHERE session_id = ${sessionId}
        ORDER BY date_trunc('milliseconds', answered_at), item_id`;
      const replay = await st.gameApi.request<{ status: string; evidenceDigest: string; finalizationVersion: number; result: { totalScore: number } }>(
        "POST",
        `/v1/internal/game/sessions/${sessionId}/finalize`,
        {
          headers: { "x-service-caller": GAME_FINALIZE_CALLER, "x-service-auth": GAME_FINALIZE_CREDENTIAL },
          body: {
            sessionId,
            finalizationVersion: 1,
            source: "realtime-game",
            evidence: { answers: stored.map((a) => ({ itemId: a.item_id, selectedIndex: a.selected_index, elapsedMs: a.elapsed_ms })) },
            requestedAt: new Date().toISOString(),
          },
        },
      );
      expect(replay.status, JSON.stringify(replay.json)).toBe(200);
      expect(replay.json.status).toBe("ALREADY_COMMITTED");
      expect(replay.json.finalizationVersion).toBe(1);
      expect(replay.json.result.totalScore).toBe(first.json.result.totalScore);
      count("internalFinalizeReplays", 1);

      const metricsAfter = st.game.finalizeMetrics.snapshot().values;
      count("duplicateReplays", metricsAfter.replay - metricsBefore.replay);
      count("duplicateConflicts", metricsAfter.conflict - metricsBefore.conflict);

      const [fin] = await st.db.game.sql<Array<{ evidence_digest: string; source: string }>>`
        SELECT evidence_digest, source FROM game_session_finalizations WHERE session_id = ${sessionId}`;
      expect(fin!.source).toBe("user-finish");
      expect(replay.json.evidenceDigest).toBe(fin!.evidence_digest);
      count("finalizations", await scalar(st.db.game.sql`SELECT count(*)::int AS n FROM game_session_finalizations WHERE session_id = ${sessionId}`));
      count("results", await scalar(st.db.game.sql`SELECT count(*)::int AS n FROM game_results WHERE session_id = ${sessionId}`));
      count("outboxRows", await scalar(st.db.game.sql`SELECT count(*)::int AS n FROM game_outbox WHERE aggregate_id = ${sessionId}`));

      // The outbox row reaches the backbone only through the relay, after the commit; a second drain adds nothing.
      expect(await scalar(st.db.backbone.sql`SELECT count(*)::int AS n FROM platform_event_backbone WHERE event_type = ${GAME_SESSION_COMPLETED}`)).toBe(0);
      const relayed = await st.drainGameRelay();
      expect(relayed.published).toBe(1);
      await st.drainGameRelay();
      const backbone = await st.db.backbone.sql<Array<{ event_id: string; envelope: { aggregateId: string; payload: { sessionId: string; totalScore: number } } }>>`
        SELECT event_id::text AS event_id, envelope FROM platform_event_backbone
        WHERE event_type = ${GAME_SESSION_COMPLETED} AND envelope->>'aggregateId' = ${sessionId}`;
      count("backboneEvents", backbone.length);
      expect(backbone[0]!.envelope.payload.sessionId).toBe(sessionId);
      expect(backbone[0]!.envelope.payload.totalScore).toBe(first.json.result.totalScore);
      const [outbox] = await st.db.game.sql<Array<{ event_id: string; published: boolean }>>`
        SELECT event_id::text AS event_id, published_at IS NOT NULL AS published FROM game_outbox WHERE aggregate_id = ${sessionId}`;
      expect(outbox).toEqual({ event_id: backbone[0]!.event_id, published: true });
    });
  }, 120_000);

  /** Shared by J2 and J3: the post the comments land on, and its author (the notification recipient). */
  const author = randomUUID();
  const commenter = randomUUID();
  let postId = "";

  async function commentOnPost(text: string): Promise<{ status: number; commentId: string }> {
    const st = s();
    if (!postId) {
      const post = await st.socialApi.request<{ id: string }>("POST", "/v1/posts", { token: st.tokenFor(author), body: { caption: "W11-X post", visibility: "public" } });
      expect(post.status, JSON.stringify(post.json)).toBe(200);
      postId = post.json.id;
    }
    const comment = await st.socialApi.request<{ id: string }>("POST", `/v1/posts/${postId}/comments`, { token: st.tokenFor(commenter), body: { text } });
    return { status: comment.status, commentId: comment.json?.id ?? "" };
  }

  async function recordsFor(commentId: string): Promise<number> {
    return scalar(s().db.notifications.sql`SELECT count(*)::int AS n FROM notification_records WHERE source_context = 'social' AND source_key = ${commentId}`);
  }

  async function backboneEventsFor(commentId: string): Promise<number> {
    return scalar(s().db.backbone.sql`SELECT count(*)::int AS n FROM platform_event_backbone WHERE event_type = ${NOTIFICATION_CREATED} AND envelope->>'aggregateId' = ${commentId}`);
  }

  it("J2 — comment with mock-email down → commit → outbox → backbone → 1 record → 5 attempts → DLQ; mock-push sent", async () => {
    await journey("J2", async (count) => {
      const st = s();
      const email = createMockEmailChannel("always");
      const push = createMockPushChannel("never");

      const { status, commentId } = await commentOnPost("W11-X J2 comment");
      expect(status).toBe(200);
      count("comments", await scalar(st.db.social.sql`SELECT count(*)::int AS n FROM social_post_comments WHERE id = ${commentId}`));
      const outbox = await st.db.social.sql<Array<{ event_id: string; recipient: string }>>`
        SELECT event_id::text AS event_id, envelope->'payload'->>'recipientUserId' AS recipient FROM social_outbox WHERE aggregate_id = ${commentId}`;
      count("outboxRows", outbox.length);
      expect(outbox[0]!.recipient).toBe(author);
      const eventId = outbox[0]!.event_id;

      await st.drainSocialRelay();
      count("backboneEvents", await backboneEventsFor(commentId));

      await st.consumeNotificationsUntil(async () => (await recordsFor(commentId)) >= 1);
      count("records", await recordsFor(commentId));
      const [record] = await st.db.notifications.sql<Array<{ id: string; recipient: string; source_event_id: string; kind: string }>>`
        SELECT id::text AS id, recipient_user_id::text AS recipient, source_event_id::text AS source_event_id, kind
        FROM notification_records WHERE source_key = ${commentId}`;
      expect(record).toMatchObject({ recipient: author, source_event_id: eventId, kind: "social.comment" });
      count("deliveries", await scalar(st.db.notifications.sql`SELECT count(*)::int AS n FROM notification_deliveries WHERE record_id = ${record!.id}`));

      // The worker (enabled explicitly; off by default) with a 1 ms bounded backoff so the five attempts run quickly.
      const config = resolveNotificationsConfig({
        ...st.notifications.config,
        databaseUrl: st.db.notifications.url,
        deliveryWorkerEnabled: true,
        worker: { pollIntervalMs: 20, batchSize: 10, leaseMs: 30_000, maxAttempts: 5 },
      });
      const started = startDeliveryWorker(config, {
        getSql: () => st.notificationsWorkerSql,
        adapters: [push, email],
        retryPolicy: { baseMs: 1, maxMs: 1, factor: 1 },
      });
      if (!started.started) throw new Error(`${TAG} the enabled delivery worker did not start`);
      const states = () =>
        st.db.notifications.sql<Array<{ channel: string; status: string; attempts: number }>>`
          SELECT channel, status, attempts FROM notification_deliveries WHERE record_id = ${record!.id} ORDER BY channel`;
      try {
        const deadline = Date.now() + 60_000;
        for (;;) {
          const rows = await states();
          const byChannel = Object.fromEntries(rows.map((r) => [r.channel, r]));
          if (byChannel["mock-push"]?.status === "sent" && byChannel["mock-email"]?.status === "dead") break;
          if (Date.now() > deadline) throw new Error(`${TAG} deliveries did not settle: ${JSON.stringify(rows)}`);
          await new Promise((r) => setTimeout(r, 25));
        }
      } finally {
        await started.worker.stop();
      }

      const rows = Object.fromEntries((await states()).map((r) => [r.channel, r]));
      count("pushSent", rows["mock-push"]?.status === "sent" ? 1 : 0);
      count("emailDead", rows["mock-email"]?.status === "dead" ? 1 : 0);
      count("emailAttempts", Number(rows["mock-email"]?.attempts ?? -1));
      const emailKey = deliveryIdempotencyKey(record!.id, "mock-email");
      const pushKey = deliveryIdempotencyKey(record!.id, "mock-push");
      expect(email.calls.filter((c) => c.idempotencyKey === emailKey).map((c) => c.outcome)).toEqual(Array(5).fill("failed"));
      expect(push.deliveredKeys()).toEqual([pushKey]);
      count(
        "deadLetters",
        await scalar(st.db.notifications.sql`SELECT count(*)::int AS n FROM notification_dead_letters d JOIN notification_deliveries n ON n.id = d.delivery_id WHERE n.record_id = ${record!.id}`,
        ),
      );
    });
  }, 180_000);

  it("J3 — backbone down: the comment still commits and nothing is lost; after recovery exactly 1 record", async () => {
    await journey("J3", async (count) => {
      const st = s();
      const down = await unreachableBackbone(st.db.backbone.url);
      try {
        // The relay runs against the unreachable backbone WHILE the comment is written.
        const relayErrors: string[] = [];
        let posted = false;
        const relayDown = st.runSocialRelayUntil(async () => posted && relayErrors.length >= 2, down.writer, relayErrors);
        const { status, commentId } = await commentOnPost("W11-X J3 comment (backbone down)");
        posted = true;
        const relaySummary = await relayDown;
        expect(status).toBe(200);
        expect(relaySummary.failedPasses).toBeGreaterThanOrEqual(2);
        count("comments", await scalar(st.db.social.sql`SELECT count(*)::int AS n FROM social_post_comments WHERE id = ${commentId}`));

        // The consumer cannot read the backbone either; its passes roll back and record nothing.
        const consumerErrors: string[] = [];
        const consumerSummary = await st.consumeNotificationsUntil(async () => consumerErrors.length >= 2, down.reader, consumerErrors);
        expect(consumerSummary.failedPasses).toBeGreaterThanOrEqual(2);

        count(
          "unpublishedWhileDown",
          await scalar(st.db.social.sql`SELECT count(*)::int AS n FROM social_outbox WHERE aggregate_id = ${commentId} AND published_at IS NULL`),
        );
        count("backboneEventsWhileDown", await backboneEventsFor(commentId));
        count("recordsWhileDown", await recordsFor(commentId));

        // Recovery: the same loops against the real backbone; the row is published once and recorded once.
        await st.drainSocialRelay();
        await st.consumeNotificationsUntil(async () => (await recordsFor(commentId)) >= 1);
        // A second relay drain and further consumer passes add nothing.
        await st.drainSocialRelay();
        let polls = 0;
        await st.consumeNotificationsUntil(async () => ++polls > 10);
        count("backboneEvents", await backboneEventsFor(commentId));
        count("records", await recordsFor(commentId));
      } finally {
        await Promise.allSettled([down.writer.end({ timeout: 1 }), down.reader.end({ timeout: 1 })]);
      }
    });
  }, 180_000);

  it("J4 — settings export → import round-trips the refresh markers through settings_refresh_schedule; the internal routes see them", async () => {
    await journey("J4", async (count) => {
      const st = s();
      const internal = { "x-service-caller": SETTINGS_REFRESH_CALLER, "x-service-auth": SETTINGS_REFRESH_CREDENTIAL };
      const source = randomUUID();
      const target = randomUUID();
      const control = randomUUID();
      const refreshedOn = "2026-11-19";

      for (const user of [source, control]) {
        const created = await st.settingsApi.request("POST", "/v1/settings/default", { token: st.tokenFor(user), body: {} });
        expect(created.status, JSON.stringify(created.json)).toBe(200);
      }
      expect((await st.settingsApi.request("POST", "/v1/internal/settings/refresh-attempt", { headers: internal, body: { userId: source } })).status).toBe(200);
      expect(
        (await st.settingsApi.request("POST", "/v1/internal/settings/refresh-success", { headers: internal, body: { userId: source, date: refreshedOn } })).status,
      ).toBe(200);
      const sourceMarkers = await st.settingsApi.request<SettingsRefreshMarkersDto>("GET", `/v1/internal/settings/refresh-markers?userId=${source}`, { headers: internal });
      expect(sourceMarkers.status).toBe(200);
      expect(sourceMarkers.json.lastRefreshDate).toBe(refreshedOn);
      expect(sourceMarkers.json.lastRefreshAttemptAt).not.toBeNull();

      const exported = await st.settingsApi.request<SettingsBackupDto>("GET", "/v1/settings/export", { token: st.tokenFor(source) });
      expect(exported.status).toBe(200);
      expect({ lastRefreshDate: exported.json.lastRefreshDate, lastRefreshAttemptAt: exported.json.lastRefreshAttemptAt }).toEqual(sourceMarkers.json);

      const e = exported.json;
      const imported = await st.settingsApi.request<SettingsBackupDto>("PUT", "/v1/settings/import", {
        token: st.tokenFor(target),
        body: {
          examDate: e.examDate,
          targetNetTotal: e.targetNetTotal,
          targetNets: e.targetNets,
          dailyReviewCap: e.dailyReviewCap,
          srDebtThreshold: e.srDebtThreshold,
          theme: e.theme,
          lastRefreshDate: e.lastRefreshDate,
          lastRefreshAttemptAt: e.lastRefreshAttemptAt,
        },
      });
      expect(imported.status, JSON.stringify(imported.json)).toBe(200);
      const reExported = await st.settingsApi.request<SettingsBackupDto>("GET", "/v1/settings/export", { token: st.tokenFor(target) });
      /** The backup minus the per-user identity and timestamps (the fields an import into another user may change). */
      const strip = (b: SettingsBackupDto) => {
        const rest: Partial<SettingsBackupDto> = { ...b };
        delete rest.userId;
        delete rest.createdAt;
        delete rest.updatedAt;
        return rest;
      };
      const roundTripped = JSON.stringify(strip(reExported.json)) === JSON.stringify(strip(e)) && JSON.stringify(strip(imported.json)) === JSON.stringify(strip(e));
      count("markersRoundTripped", roundTripped ? 1 : 0);
      expect(strip(reExported.json)).toEqual(strip(e));

      const targetMarkers = await st.settingsApi.request<SettingsRefreshMarkersDto>("GET", `/v1/internal/settings/refresh-markers?userId=${target}`, { headers: internal });
      expect(targetMarkers.status).toBe(200);
      count("internalMarkersMatch", JSON.stringify(targetMarkers.json) === JSON.stringify(sourceMarkers.json) ? 1 : 0);

      // The scheduler reads the imported date: refreshed today → not a candidate; the never-refreshed control is.
      const candidates = await st.settingsApi.request<{ userIds: string[] }>("POST", "/v1/internal/settings/refresh-candidates", {
        headers: internal,
        body: { today: refreshedOn, priorityUserIds: [], priorityLimit: 0, totalLimit: 10 },
      });
      expect(candidates.status).toBe(200);
      expect(candidates.json.userIds).toContain(control);
      expect(candidates.json.userIds).not.toContain(target);
      expect(candidates.json.userIds).not.toContain(source);

      const [row] = await st.db.settings.sql<Array<{ last_refresh_date: string | null }>>`
        SELECT last_refresh_date::text AS last_refresh_date FROM public.settings_refresh_schedule WHERE user_id = ${target}`;
      expect(row?.last_refresh_date).toBe(refreshedOn);
      count("scheduleRows", await scalar(st.db.settings.sql`SELECT count(*)::int AS n FROM public.settings_refresh_schedule WHERE user_id = ${target}`));
      // The pre-split `settings` marker columns stay unread and unwritten (compatibility window, §3.6).
      count(
        "legacyMarkerColumnsWritten",
        await scalar(st.db.settings.sql`SELECT count(*)::int AS n FROM public.settings WHERE last_refresh_date IS NOT NULL OR last_refresh_attempt_at IS NOT NULL`,
        ),
      );
    });
  }, 120_000);

  it("J5 — a moderator (Social-owned role, operator CLI) hides a reported post → it disappears from the feed", async () => {
    await journey("J5", async (count) => {
      const st = s();
      const poster = randomUUID();
      const reporter = randomUUID();
      const moderator = randomUUID();
      const reporterToken = st.tokenFor(reporter);
      const moderatorToken = st.tokenFor(moderator);

      const post = await st.socialApi.request<{ id: string }>("POST", "/v1/posts", { token: st.tokenFor(poster), body: { caption: "W11-X J5 post", visibility: "public" } });
      expect(post.status).toBe(200);
      const target = post.json.id;
      /** Occurrences of the post in the reporter's discovery feed; the poster's own feed must agree. */
      const feedHits = async () => {
        const feed = await st.socialApi.request<SocialFeedPageDto>("GET", "/v1/feed/discovery?limit=50", { token: reporterToken });
        expect(feed.status).toBe(200);
        const byUser = await st.socialApi.request<SocialFeedPageDto>("GET", `/v1/feed/users/${poster}?limit=50`, { token: reporterToken });
        expect(byUser.status).toBe(200);
        const hits = feed.json.items.filter((p) => p.id === target).length;
        expect(byUser.json.items.filter((p) => p.id === target).length, "user feed agrees with the discovery feed").toBe(hits);
        return hits;
      };
      count("feedHitsBefore", await feedHits());

      const reported = await st.socialApi.request<{ reportId: string }>("POST", "/v1/reports", { token: reporterToken, body: { targetType: "post", targetId: target, reason: "spam" } });
      expect(reported.status, JSON.stringify(reported.json)).toBe(200);
      count("reports", await scalar(st.db.social.sql`SELECT count(*)::int AS n FROM social_reports WHERE target_type = 'post' AND target_id = ${target}`));

      // Not a moderator yet → 403 (authz is a Social-owned row only).
      expect((await st.socialApi.request("POST", `/v1/moderation/reports/${reported.json.reportId}/resolve`, { token: moderatorToken, body: { action: "hide" } })).status).toBe(403);
      const out: string[] = [];
      const err: string[] = [];
      const exit = await runModeratorCli({ argv: ["grant", moderator, "--operator", "w11x-e2e"], env: { SOCIAL_DATABASE_URL: st.db.social.url }, out: (l) => out.push(l), err: (l) => err.push(l) });
      expect(exit, err.join("\n")).toBe(0);

      const pending = await st.socialApi.request<{ items: Array<{ id: string }> }>("GET", "/v1/moderation/reports?status=pending", { token: moderatorToken });
      expect(pending.status).toBe(200);
      expect(pending.json.items.map((r) => r.id)).toContain(reported.json.reportId);
      const resolved = await st.socialApi.request("POST", `/v1/moderation/reports/${reported.json.reportId}/resolve`, { token: moderatorToken, body: { action: "hide" } });
      expect(resolved.status, JSON.stringify(resolved.json)).toBe(200);

      count("hiddenPosts", await scalar(st.db.social.sql`SELECT count(*)::int AS n FROM social_posts WHERE id = ${target} AND hidden_at IS NOT NULL`));
      count(
        "moderationActions",
        await scalar(st.db.social.sql`SELECT count(*)::int AS n FROM social_moderation_actions WHERE action = 'hide' AND target_type = 'post' AND target_id = ${target} AND moderator_user_id = ${moderator}`,
        ),
      );
      count("feedHitsAfter", await feedHits());
    });
  }, 120_000);
});
