/**
 * W11-N test support — synthetic `notification.created` v1 envelopes (shape of the W11-C golden
 * `contracts/conformance/notifications.notification-created.v1.golden.json`). Synthetic identifiers only.
 */

import { randomUUID } from "node:crypto";
import type { NotificationCreatedV1Event, NotificationKind } from "@kpss/contracts";

export interface EnvelopeOverrides {
  eventId?: string;
  kind?: NotificationKind | string;
  sourceKey?: string;
  recipientUserId?: string;
  params?: Record<string, string>;
}

export function makeNotificationEnvelope(overrides: EnvelopeOverrides = {}): NotificationCreatedV1Event {
  const eventId = overrides.eventId ?? randomUUID();
  const kind = (overrides.kind ?? "social.comment") as NotificationKind;
  const sourceKey = overrides.sourceKey ?? `${kind}:${randomUUID()}`;
  const occurredAt = "2026-11-18T09:31:00.000Z";
  const correlationId = `w11n-${randomUUID().replace(/-/g, "").slice(0, 20)}`;
  return {
    eventId,
    type: "notification.created",
    version: "1.0.0",
    occurredAt,
    traceId: correlationId,
    producer: "kpss-social-api",
    payload: {
      sourceContext: "social",
      sourceKey,
      recipientUserId: overrides.recipientUserId ?? randomUUID(),
      kind,
      params: overrides.params ?? { actorUserId: randomUUID(), postId: randomUUID() },
      occurredAt,
    },
    correlationId,
    causationId: null,
    aggregateType: "notification-source",
    aggregateId: sourceKey,
  };
}
