/**
 * W6-P — the PublishedSet: what the owners published, read from the platform event backbone (WAVE6_EXECUTION_BRIEF
 * §4 "W6-P" "Backbone access"; §1 C3 / C19 / C25; §7 R1-6(b)).
 *
 *   - {@link readPublishedSet} takes the backbone connection string as a PARAMETER, opens its own `postgres` client and
 *     reads through W6-M's injected-connection reader (`materializer/platform-backbone-reader.ts`) — never through the
 *     materializer's configuration module, and no env read here (the CLI passes `--backbone-url`);
 *   - rows carry the schema-valid wire form = the `envelope` column (R1-6(b)), for exactly the two subscribed types
 *     `knowledge_engine.content_version.published` v1 and `question_bank.question_version.published` v1 (C19);
 *   - {@link buildPublishedSet} (pure) validates every envelope with `validateKeContentVersionPublishedEvent` /
 *     `validateQuestionBankQuestionVersionPublishedEvent`: an invalid one is a finding naming its event id (never a
 *     silent skip); versions are deduplicated by version id, never by event id (C25); the same version id published
 *     with a different identity or `contentHash` is a conflict finding.
 *
 * The set holds ids, sequences and hashes only (C3): no source body.
 */

import postgres from "postgres";
import {
  validateKeContentVersionPublishedEvent,
  validateQuestionBankQuestionVersionPublishedEvent,
} from "@kpss/contracts";
import { DELIVERY_BACKBONE_EVENT_TYPES, type DeliveryBackboneEventType } from "../delivery/model.js";
import { createPlatformBackboneReader } from "../materializer/platform-backbone-reader.js";
import type { DeliveryParityFinding } from "./delivery-parity.js";

/** One backbone row as the reconciliation needs it (`envelope` = the parsed `envelope` column, or its JSON text). */
export interface BackboneEnvelopeRow {
  readonly eventType: string;
  /** `append_xid` as a decimal string. */
  readonly appendXid: string;
  readonly eventId: string;
  readonly envelope: unknown;
}

/** One published version (C3: identity, sequence and hash only). */
export interface PublishedVersion {
  readonly eventType: DeliveryBackboneEventType;
  /** KE `contentVersionId` / QB `questionVersionId`. */
  readonly versionId: string;
  /** KE `artifactId` / QB `questionId` (the event's `aggregateId`). */
  readonly aggregateId: string;
  /** KE `artifactKind` (concept | fact_node | block | page); null for QB. */
  readonly keArtifactKind: string | null;
  /** The per-artifact publish sequence. */
  readonly publishSequence: number;
  readonly contentHash: string;
  /** The first event (in backbone order) that published this version. */
  readonly eventId: string;
  readonly appendXid: string;
}

export interface PublishedSet {
  /** By version id. */
  readonly versions: ReadonlyMap<string, PublishedVersion>;
  /** The latest published KE version per artifact id (max per-artifact publishSequence). */
  readonly latestKeByArtifact: ReadonlyMap<string, PublishedVersion>;
  /** Every row read, duplicates included. */
  readonly eventCount: number;
  /** INVALID_ENVELOPE / PUBLISHED_VERSION_CONFLICT findings. */
  readonly findings: readonly DeliveryParityFinding[];
}

function parseEnvelope(envelope: unknown): unknown {
  if (typeof envelope !== "string") return envelope;
  try {
    return JSON.parse(envelope) as unknown;
  } catch {
    return undefined;
  }
}

function toVersion(row: BackboneEnvelopeRow): PublishedVersion | null {
  const e = parseEnvelope(row.envelope);
  if (row.eventType === "knowledge_engine.content_version.published") {
    if (!validateKeContentVersionPublishedEvent(e) || e.type !== row.eventType || e.eventId !== row.eventId) return null;
    const p = e.payload;
    return {
      eventType: row.eventType,
      versionId: p.contentVersionId,
      aggregateId: p.artifactId,
      keArtifactKind: p.artifactKind,
      publishSequence: p.publishSequence,
      contentHash: p.contentHash,
      eventId: row.eventId,
      appendXid: row.appendXid,
    };
  }
  if (row.eventType === "question_bank.question_version.published") {
    if (!validateQuestionBankQuestionVersionPublishedEvent(e) || e.type !== row.eventType || e.eventId !== row.eventId) return null;
    const p = e.payload;
    return {
      eventType: row.eventType,
      versionId: p.questionVersionId,
      aggregateId: p.questionId,
      keArtifactKind: null,
      publishSequence: p.publishSequence,
      contentHash: p.contentHash,
      eventId: row.eventId,
      appendXid: row.appendXid,
    };
  }
  return null;
}

const sameIdentity = (a: PublishedVersion, b: PublishedVersion) =>
  a.eventType === b.eventType &&
  a.aggregateId === b.aggregateId &&
  a.keArtifactKind === b.keArtifactKind &&
  a.publishSequence === b.publishSequence &&
  a.contentHash === b.contentHash;

/** Builds the PublishedSet from backbone rows (pure; rows in backbone order). */
export function buildPublishedSet(rows: Iterable<BackboneEnvelopeRow>): PublishedSet {
  const versions = new Map<string, PublishedVersion>();
  const findings: DeliveryParityFinding[] = [];
  const conflicted = new Set<string>();
  let eventCount = 0;
  for (const row of rows) {
    eventCount++;
    const v = toVersion(row);
    if (!v) {
      findings.push({
        code: "INVALID_ENVELOPE",
        artifactKind: null,
        key: row.eventId,
        detail: `${row.eventType} envelope (append_xid ${row.appendXid}) fails its v1 validator`,
      });
      continue;
    }
    const seen = versions.get(v.versionId);
    if (!seen) {
      versions.set(v.versionId, v);
    } else if (!sameIdentity(seen, v) && !conflicted.has(v.versionId)) {
      conflicted.add(v.versionId);
      findings.push({
        code: "PUBLISHED_VERSION_CONFLICT",
        artifactKind: v.keArtifactKind === null ? "learner_question" : "ke_content_version",
        key: v.versionId,
        detail: `events ${seen.eventId} and ${v.eventId} publish this version with different identity or contentHash`,
      });
    }
    // an identical re-publication under another event id is a duplicate (C25), not a finding
  }

  const latestKeByArtifact = new Map<string, PublishedVersion>();
  const tied = new Set<string>();
  for (const v of versions.values()) {
    if (v.eventType !== "knowledge_engine.content_version.published") continue;
    const cur = latestKeByArtifact.get(v.aggregateId);
    if (!cur || v.publishSequence > cur.publishSequence) {
      latestKeByArtifact.set(v.aggregateId, v);
      tied.delete(v.aggregateId);
    } else if (v.publishSequence === cur.publishSequence) {
      tied.add(v.aggregateId);
    }
  }
  for (const artifactId of [...tied].sort()) {
    findings.push({
      code: "PUBLISHED_VERSION_CONFLICT",
      artifactKind: "ke_content_version",
      key: artifactId,
      detail: `two content versions of KE artifact ${artifactId} share publishSequence ${latestKeByArtifact.get(artifactId)!.publishSequence}`,
    });
  }
  return { versions, latestKeByArtifact, eventCount, findings };
}

/** The read port {@link readPublishedSet} drains: one page of settled rows of one event type strictly after a cursor. */
export interface BackboneEnvelopePager {
  readPage(eventType: DeliveryBackboneEventType, after: { appendXid: string; eventId: string } | null): Promise<readonly BackboneEnvelopeRow[]>;
}

export interface ReadPublishedSetOptions {
  /** Test seam: the pager over an opened client (default: W6-M's backbone reader). */
  readonly pagerFor?: (sql: postgres.Sql) => BackboneEnvelopePager;
  /** Upper bound on pages per event type (fail closed instead of looping forever). Default 100 000. */
  readonly maxPages?: number;
}

/** Default pager: W6-M's injected-connection backbone reader (`poll` = raw settled rows, whole transactions, keyset order). */
export function platformBackbonePager(sql: postgres.Sql): BackboneEnvelopePager {
  const reader = createPlatformBackboneReader(sql);
  return {
    async readPage(eventType, after) {
      const rows = await reader.poll(eventType, after);
      // raw rows: envelope validation happens in buildPublishedSet, so an invalid one becomes a named finding
      return rows.map((r) => ({ eventType: r.eventType, appendXid: r.appendXid, eventId: r.eventId, envelope: r.envelopeJson }));
    },
  };
}

/** The `application_name` of the reconciliation's own backbone connection. */
export const PUBLISHED_SET_READER_APPLICATION_NAME = "kpss-content-delivery-parity";

/**
 * Drains every settled row of both subscribed event types from the backbone at `backboneUrl` (opened here, closed
 * before returning) and builds the PublishedSet. Throws on a connection or read failure (the CLI's own refusal).
 */
export async function readPublishedSet(backboneUrl: string, options: ReadPublishedSetOptions = {}): Promise<PublishedSet> {
  const sql = postgres(backboneUrl, {
    max: 1,
    prepare: false,
    idle_timeout: 5,
    connect_timeout: 10,
    onnotice: () => undefined,
    connection: { application_name: PUBLISHED_SET_READER_APPLICATION_NAME, default_transaction_read_only: true },
  });
  try {
    const pager = (options.pagerFor ?? platformBackbonePager)(sql);
    const maxPages = options.maxPages ?? 100_000;
    const rows: BackboneEnvelopeRow[] = [];
    for (const eventType of DELIVERY_BACKBONE_EVENT_TYPES) {
      let after: { appendXid: string; eventId: string } | null = null;
      for (let page = 0; ; page++) {
        if (page >= maxPages) throw new Error(`backbone read of ${eventType} exceeded ${maxPages} pages`);
        const batch = await pager.readPage(eventType, after);
        if (batch.length === 0) break;
        for (const row of batch) {
          if (row.eventType !== eventType) throw new Error(`backbone reader returned a ${row.eventType} row for ${eventType}`);
          rows.push(row);
        }
        const last = batch[batch.length - 1]!;
        after = { appendXid: last.appendXid, eventId: last.eventId };
      }
    }
    return buildPublishedSet(rows);
  } finally {
    await sql.end({ timeout: 5 });
  }
}
