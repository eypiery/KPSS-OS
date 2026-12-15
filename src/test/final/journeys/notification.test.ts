import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  NOTIFICATION_CREATED_EVENT_TYPE,
  hasNotificationCreatedAggregateIdentity,
  validateNotificationCreatedV1Event,
  type NotificationCreatedV1Event,
} from "@kpss/contracts";
import {
  REPO_ROOT,
  assertStackReachable,
  createEphemeralStubLearner,
  deleteStubLearner,
  getFinalTopology,
  httpRequest,
  isFinalStackEnabled,
  openTopologyDbClients,
  pollUntil,
  recordJourneyProbeResult,
  scalarCount,
  type StackTopology,
  type TopologyDbClients,
} from "../support/stack-client";

const NOTIFICATION_BLOCKER =
  "notifications-api exposes only /health/live, /health/ready, and /v1/meta with zero user/read-status routes (D-W11-3). " +
  "Backbone consumer + mock-channel worker intake are operational, but the canonical journey includes User Read Status & Delivery.";

describe("FP-J [Notification] static D-W11-3 user-route absence pin", () => {
  it("pins that notifications-api registers health + meta routes only and validates notification.created v1 contract", () => {
    const routesIndex = fs.readFileSync(
      path.join(REPO_ROOT, "services", "notifications-api", "src", "routes", "index.ts"),
      "utf8",
    );
    expect(routesIndex).toContain("registerHealthRoutes");
    expect(routesIndex).toContain("registerMetaRoutes");
    expect(routesIndex).not.toMatch(/\/v1\/notifications|markRead|readStatus|unread/i);

    const sampleEvent: NotificationCreatedV1Event = {
      eventId: randomUUID(),
      type: NOTIFICATION_CREATED_EVENT_TYPE,
      version: "1.0.0",
      occurredAt: new Date().toISOString(),
      traceId: "fpj-notif-static-check",
      correlationId: "fpj-notif-static-check",
      causationId: null,
      producer: "kpss-social-api",
      aggregateType: "notification-source",
      aggregateId: "comment-123",
      payload: {
        sourceContext: "social",
        sourceKey: "comment-123",
        recipientUserId: randomUUID(),
        kind: "social.comment",
        params: { actorLabel: "Aday" },
        occurredAt: new Date().toISOString(),
      },
    };
    expect(validateNotificationCreatedV1Event(sampleEvent)).toBe(true);
    expect(hasNotificationCreatedAggregateIdentity(sampleEvent)).toBe(true);
  });
});

describe.skipIf(!isFinalStackEnabled())("FP-J [Notification] live stack probe and D-W11-3 pin", () => {
  let topology: StackTopology;
  let dbs: TopologyDbClients;

  beforeAll(async () => {
    topology = getFinalTopology();
    await assertStackReachable(topology);
    dbs = openTopologyDbClients(topology);
  }, 60_000);

  afterAll(async () => {
    await dbs?.closeAll();
  });

  it("pins user-route absence on notifications-api while proving Social -> relay -> backbone -> worker delivery idempotency", async () => {
    const startedAt = Date.now();
    const author = await createEphemeralStubLearner(topology, "fpj-notif-author");
    const commenter = await createEphemeralStubLearner(topology, "fpj-notif-commenter");

    try {
      // 1. Pin user-route absence on live notifications-api (D-W11-3)
      const ready = await httpRequest(`${topology.apiUrls.notifications}/health/ready`);
      expect(ready.status).toBe(200);
      const meta = await httpRequest(`${topology.apiUrls.notifications}/v1/meta`);
      expect(meta.status).toBe(200);

      for (const userRoute of [
        { method: "GET" as const, path: "/v1/notifications" },
        { method: "GET" as const, path: "/v1/notifications/unread-count" },
        { method: "POST" as const, path: "/v1/notifications/read" },
        { method: "PATCH" as const, path: `/v1/notifications/${randomUUID()}/read` },
      ]) {
        const res = await httpRequest(`${topology.apiUrls.notifications}${userRoute.path}`, {
          method: userRoute.method,
          bearerToken: author.accessToken,
        });
        expect(res.status, `${userRoute.method} ${userRoute.path} must stay absent (404)`).toBe(404);
      }

      // 2. Partial pipeline probe: Social post -> comment -> social_outbox -> social-relay -> platform_event_backbone -> notifications_records -> worker
      const postRes = await httpRequest<{ id: string }>(`${topology.apiUrls.social}/v1/posts`, {
        method: "POST",
        bearerToken: author.accessToken,
        body: { caption: "FP-J notification probe post", visibility: "public" },
      });
      expect(postRes.status, postRes.text).toBe(200);

      const commentRes = await httpRequest<{ id: string }>(
        `${topology.apiUrls.social}/v1/posts/${postRes.json.id}/comments`,
        {
          method: "POST",
          bearerToken: commenter.accessToken,
          body: { text: "FP-J comment triggering notification.created" },
        },
      );
      expect(commentRes.status, commentRes.text).toBe(200);
      const commentId = commentRes.json.id;

      const outboxRow = await pollUntil(
        `social_outbox row for comment ${commentId}`,
        async () => {
          const rows = await dbs.social<{ event_id: string; canonical_envelope: string; envelope: unknown }[]>`
            SELECT event_id::text AS event_id, envelope::text AS canonical_envelope, envelope
            FROM social_outbox
            WHERE aggregate_id = ${commentId} AND event_type = ${NOTIFICATION_CREATED_EVENT_TYPE}
            LIMIT 1
          `;
          return rows[0] ?? null;
        },
      );
      const eventId = outboxRow.event_id;

      // Wait for social-relay to publish into platform_event_backbone
      const backboneRow = await pollUntil(
        `platform_event_backbone row ${eventId}`,
        async () => {
          const rows = await dbs.platformBackbone<{ event_id: string; canonical_envelope: string; envelope: unknown }[]>`
            SELECT event_id::text AS event_id, canonical_envelope, envelope
            FROM platform_event_backbone
            WHERE event_id = ${eventId}::uuid
            LIMIT 1
          `;
          return rows[0] ?? null;
        },
      );

      // Simulate double relay replay on platform_event_backbone (same event_id, ON CONFLICT DO NOTHING)
      await dbs.platformBackbone`
        INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
        VALUES (
          ${eventId}::uuid,
          ${NOTIFICATION_CREATED_EVENT_TYPE},
          ${backboneRow.canonical_envelope},
          ${dbs.platformBackbone.json(backboneRow.envelope as never)}::jsonb
        )
        ON CONFLICT (event_id) DO NOTHING
      `;

      // Wait for notifications-consumer to record exactly 1 notification_records row
      const notifRecord = await pollUntil(
        `notification_records row for event ${eventId}`,
        async () => {
          const rows = await dbs.notifications<{ id: string; created_at: Date }[]>`
            SELECT id::text AS id, created_at
            FROM notification_records
            WHERE source_event_id = ${eventId}::uuid
            LIMIT 1
          `;
          return rows[0] ?? null;
        },
      );

      const recordCount = await scalarCount(
        dbs.notifications`SELECT count(*)::int AS n FROM notification_records WHERE source_event_id = ${eventId}::uuid`,
      );
      expect(recordCount).toBe(1);

      // Wait for notifications-worker to settle mock-channel deliveries to 'sent'
      const deliveries = await pollUntil(
        `notification_deliveries settled for record ${notifRecord.id}`,
        async () => {
          const rows = await dbs.notifications<{ channel: string; status: string; updated_at: Date }[]>`
            SELECT channel, status, updated_at
            FROM notification_deliveries
            WHERE record_id = ${notifRecord.id}::uuid
            ORDER BY channel
          `;
          if (rows.length === 0) return null;
          return rows.every((r) => r.status === "sent") ? rows : null;
        },
      );

      const firstAttemptDelayMs = Math.max(
        0,
        Math.min(...deliveries.map((d) => new Date(d.updated_at).getTime())) -
          new Date(notifRecord.created_at).getTime(),
      );

      recordJourneyProbeResult({
        journeyId: "CJ-NOTIFICATION-DELIVERY",
        canonicalM38Name: "Notification",
        status: "FUTURE_CONTEXT_REQUIRED",
        verificationMode: "future_gate",
        outcome: "PINNED_FUTURE",
        durationMs: Date.now() - startedAt,
        recordedAt: new Date().toISOString(),
        blockerReason: NOTIFICATION_BLOCKER,
        metrics: {
          eventId,
          notificationRecordId: notifRecord.id,
          recordCountAfterReplay: recordCount,
          settledChannels: deliveries.map((d) => d.channel),
          firstAttemptDelayMs,
        },
      });
    } finally {
      await deleteStubLearner(topology, author.userId);
      await deleteStubLearner(topology, commenter.userId);
    }
  });
});
