/**
 * @fileoverview W11-N — Notifications domain vocabulary (WAVE11_EXECUTION_BRIEF §4 "W11-N", D-W11-14).
 *
 * v1 channels are the two mock adapters ONLY; real channels and vendors are TBD (§FTA48) and deferred
 * (`W11-EXT-NOTIFICATION-PROVIDERS`). The `kind` vocabulary is the W11-C contract's closed list.
 */

import type { NotificationKind, NotificationSourceContext } from "@kpss/contracts";

export const NOTIFICATION_CHANNELS = ["mock-push", "mock-email"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/** `notification_deliveries.status`: pending (never attempted or leased) → sent | failed (retry wait) → dead (DLQ). */
export const DELIVERY_STATUSES = ["pending", "sent", "failed", "dead"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

/** The stable per-channel idempotency key handed to the adapter on EVERY attempt: `<record_id>:<channel>`. */
export function deliveryIdempotencyKey(recordId: string, channel: NotificationChannel): string {
  return `${recordId}:${channel}`;
}

/** One durable notification record (the fact; never touched by delivery outcomes). */
export interface NotificationRecord {
  id: string;
  recipientUserId: string;
  kind: NotificationKind;
  sourceContext: NotificationSourceContext;
  sourceKey: string;
  sourceEventId: string;
  params: Record<string, string>;
  createdAt: string;
}

/** What a channel adapter is asked to deliver. No secrets, no envelope internals. */
export interface ChannelMessage {
  recordId: string;
  deliveryId: string;
  channel: NotificationChannel;
  recipientUserId: string;
  kind: NotificationKind;
  sourceContext: NotificationSourceContext;
  sourceKey: string;
  params: Record<string, string>;
  /** 1-based attempt number of THIS send. */
  attempt: number;
}
