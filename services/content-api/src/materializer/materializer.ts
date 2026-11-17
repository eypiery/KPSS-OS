/**
 * W6-M — the delivery-ready materializer: one drain from the platform event backbone into ONE new sealed generation
 * (WAVE6_EXECUTION_BRIEF §2 T1, T2, T4, T5, T8; §4 W6-M; D-W6-13).
 *
 * One run, under the single-writer lock `<root>/.materializer.lock`:
 *   1. read `<root>/CURRENT.json`; refuse while `pinned` (T8: a rollback hold — exit 4);
 *   2. load + fully verify the current generation (a defect is an incident);
 *   3. read every settled backbone row after the cursor SEALED INSIDE the current manifest (`sources.backbone`, T4) —
 *      exact subscription to the KE content-version and QB question-version published events, envelopes validated,
 *      deduplicated by version id (C25); versions already in the generation are skipped (same identity) or an incident
 *      (different identity);
 *   4. nothing new → exit 2, nothing written;
 *   5. fetch each new version from its owner route (`PublishedVersionSource`), verify it against its event (`verify.ts`)
 *      — any verification failure, owner NOT_FOUND / INTEGRITY_FAILURE, invalid envelope or conflict is an INCIDENT:
 *      a record under `<root>/incidents/`, exit 3, NOTHING sealed, the cursor not advanced; an unreachable owner or
 *      backbone is exit 5 with nothing written; an owner NOT_DELIVERABLE answer is a HELD entry (T5);
 *   6. decide READY / HELD for every materialized version (`delivery-ready.ts`; held entries are re-evaluated);
 *   7. write generation N+1 (N = the highest sequence on disk): every previous entry and artifact carried forward
 *      byte-identically, the new entries and artifacts (`learner_question` always `secure` under `secure/`, D-W6-13), the
 *      advanced cursor; seal; re-load and verify the sealed generation; swap the pointer atomically.
 * Each successful run = exactly one new sealed generation + one pointer switch. No artifact or generation is ever
 * deleted.
 */

import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE } from "@kpss/contracts";
import { listGenerationSequences, loadGeneration } from "../delivery/file-generation-store.js";
import type { GenerationStoreView } from "../delivery/generation-store.js";
import { GenerationBuilder, removeStaleStaging, switchPointer, type SealInput } from "../delivery/generation-writer.js";
import { GenerationIntegrityError, verifyArtifactBytes } from "../delivery/integrity.js";
import {
  KE_DELIVERY_PROJECTION_VERSION,
  visibilityForKind,
  type DeliveryManifestEntry,
  type DeliveryPointer,
} from "../delivery/model.js";
import { PUBLIC_ARTIFACT_DIR, SECURE_ARTIFACT_DIR, generationDir, readPointer } from "../delivery/pointer.js";
import {
  decideDeliveryReady,
  parseHeldReason,
  type DeliveryCandidate,
  type DeliveryDecision,
  type MaterializedArtifactKind,
} from "./delivery-ready.js";
import { MaterializerIncidentError, writeIncident, type MaterializerIncident } from "./incidents.js";
import { GenerationsLockHeldError, acquireGenerationsLock } from "./lock.js";
import {
  BackboneEnvelopeInvalidError,
  BackboneTransactionTooLargeError,
  BackboneVersionConflictError,
  type BackboneReadResult,
  type PlatformBackboneReader,
  type PublishedVersionEvent,
} from "./platform-backbone-reader.js";
import type { PublishedVersionFetchOutcome, PublishedVersionSource } from "./published-version-source.js";
import { verifyKeContentVersionDelivery, verifyLearnerQuestionArtifact, type VerifiedArtifact } from "./verify.js";

export type MaterializeOutcome =
  | {
      readonly status: "MATERIALIZED";
      readonly generationId: string;
      readonly generationSequence: number;
      readonly manifestKey: string;
      readonly newEntries: number;
      readonly readyEntries: number;
      readonly heldEntries: number;
    }
  | { readonly status: "NOTHING_NEW"; readonly generationId: string }
  | { readonly status: "INCIDENT"; readonly incident: MaterializerIncident; readonly incidentPath: string }
  | { readonly status: "PINNED"; readonly generationId: string | null }
  | { readonly status: "SOURCE_UNAVAILABLE"; readonly reason: string }
  | { readonly status: "CONFIGURATION_REFUSED"; readonly reason: string }
  | { readonly status: "LOCK_HELD"; readonly reason: string };

/**
 * The pinned process exit codes of `materializer-index.ts` (§4 W6-M): 0 drained / 2 nothing new / 3 incident /
 * 4 pinned / 5 source unavailable / 6 configuration refused. A held lock (another writer is active) is reported as 5
 * ("cannot proceed now, retry later"; nothing written).
 */
export const MATERIALIZER_EXIT_CODES: Readonly<Record<MaterializeOutcome["status"], number>> = Object.freeze({
  MATERIALIZED: 0,
  NOTHING_NEW: 2,
  INCIDENT: 3,
  PINNED: 4,
  SOURCE_UNAVAILABLE: 5,
  LOCK_HELD: 5,
  CONFIGURATION_REFUSED: 6,
});

export interface MaterializerDeps {
  /** The writable generations root (never the baked root; `config.ts` refuses it). */
  readonly generationsDir: string;
  readonly reader: PlatformBackboneReader;
  readonly source: PublishedVersionSource;
  /** Clock seam (seal time, incident time). */
  readonly now?: () => Date;
  /** Owner fetches in flight at once (default 8). */
  readonly fetchConcurrency?: number;
}

const MATERIALIZED_KINDS: readonly MaterializedArtifactKind[] = ["ke_content_version", "learner_question"];

const isMaterializedKind = (kind: string): kind is MaterializedArtifactKind => (MATERIALIZED_KINDS as readonly string[]).includes(kind);

const kindOfEvent = (event: PublishedVersionEvent): MaterializedArtifactKind =>
  event.eventType === KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE ? "ke_content_version" : "learner_question";

class SourceUnavailableError extends Error {}

function incident(kind: MaterializerIncident["kind"], detail: string, event?: PublishedVersionEvent): MaterializerIncidentError {
  return new MaterializerIncidentError({
    kind,
    detail,
    eventType: event?.eventType ?? null,
    eventId: event?.eventId ?? null,
    versionId: event?.versionId ?? null,
  });
}

async function isDirectory(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

/** The canonical text of an entry's artifact (READY from the loaded view; HELD bytes re-read and re-verified from disk). */
async function artifactTextOf(root: string, view: GenerationStoreView, entry: DeliveryManifestEntry): Promise<string> {
  const key = entry.artifactKey;
  if (key === null) throw new Error("entry has no artifact");
  const served = view.getArtifact(key);
  if (served) return served.canonicalText;
  const folder = entry.visibility === "public" ? PUBLIC_ARTIFACT_DIR : SECURE_ARTIFACT_DIR;
  const bytes = await readFile(path.join(generationDir(root, view.generationSequence), folder, `${key}.json`));
  return verifyArtifactBytes(key, bytes, `${folder}/${key}.json`).text;
}

interface CarriedCandidate {
  readonly candidate: DeliveryCandidate;
  readonly entry: DeliveryManifestEntry;
  readonly text: string | null;
}

/** Rebuilds the delivery candidates of the materialized entries already in the current generation. */
async function carriedCandidates(root: string, view: GenerationStoreView): Promise<CarriedCandidate[]> {
  const out: CarriedCandidate[] = [];
  for (const entry of view.manifest.entries) {
    if (!isMaterializedKind(entry.artifactKind)) continue;
    const bad = (why: string) => incident("CURRENT_GENERATION_INVALID", `(${entry.artifactKind}, ${entry.logicalKey}): ${why}`);
    if (entry.sourceVersionId === null || entry.sourcePublishSequence === null || entry.sourceContentHash === null) {
      throw bad("materialized entry without provenance");
    }
    let artifactId: string;
    let required: string[] = [];
    let text: string | null = null;
    let notDeliverableReason: string | null = null;
    if (entry.artifactKey !== null) {
      text = await artifactTextOf(root, view, entry);
      const body = JSON.parse(text) as Record<string, unknown>;
      const id = entry.artifactKind === "ke_content_version" ? body.artifactId : body.questionId;
      if (typeof id !== "string") throw bad("artifact names no artifact id");
      artifactId = id;
      if (entry.artifactKind === "ke_content_version" && body.artifactKind === "page" && Array.isArray(body.resolvedBlocks)) {
        required = (body.resolvedBlocks as Array<{ contentVersionId?: unknown }>).map((b) => String(b.contentVersionId));
      }
    } else {
      const parsed = parseHeldReason(entry.heldReason);
      if (!parsed || parsed.code !== "NOT_DELIVERABLE") throw bad("held entry without bytes has no NOT_DELIVERABLE reason");
      artifactId = parsed.artifactId;
      const reason = entry.heldReason ?? "";
      const colon = reason.indexOf(": ");
      notDeliverableReason = colon >= 0 ? reason.slice(colon + 2) : null;
    }
    out.push({
      entry,
      text,
      candidate: {
        artifactKind: entry.artifactKind,
        versionId: entry.sourceVersionId,
        artifactId,
        publishSequence: entry.sourcePublishSequence,
        contentHash: entry.sourceContentHash,
        artifactKey: entry.artifactKey,
        notDeliverableReason,
        requiredContentVersionIds: required,
      },
    });
  }
  return out;
}

interface FetchedCandidate {
  readonly event: PublishedVersionEvent;
  readonly candidate: DeliveryCandidate;
  readonly verified: VerifiedArtifact | null;
}

async function fetchAll(
  source: PublishedVersionSource,
  events: readonly PublishedVersionEvent[],
  concurrency: number,
): Promise<FetchedCandidate[]> {
  const results: Array<FetchedCandidate | undefined> = new Array(events.length);
  let next = 0;
  let stop: Error | null = null;

  const handle = (event: PublishedVersionEvent, outcome: PublishedVersionFetchOutcome): FetchedCandidate => {
    const kind = kindOfEvent(event);
    const base = {
      artifactKind: kind,
      versionId: event.versionId,
      artifactId: event.artifactId,
      publishSequence: event.publishSequence,
      contentHash: event.contentHash,
    };
    switch (outcome.kind) {
      case "UNAVAILABLE":
        throw new SourceUnavailableError(outcome.reason);
      case "NOT_FOUND":
        throw incident("OWNER_NOT_FOUND", "the owner has no such published version", event);
      case "INTEGRITY_FAILURE":
        throw incident("OWNER_INTEGRITY_FAILURE", outcome.reason, event);
      case "NOT_DELIVERABLE":
        if (kind !== "ke_content_version") throw new SourceUnavailableError("unexpected NOT_DELIVERABLE from the QB route");
        return {
          event,
          verified: null,
          candidate: { ...base, artifactKey: null, notDeliverableReason: outcome.reason, requiredContentVersionIds: [] },
        };
      case "OK": {
        const result =
          event.eventType === KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE
            ? verifyKeContentVersionDelivery(event, outcome.body)
            : verifyLearnerQuestionArtifact(event, outcome.body);
        if (!result.ok) throw incident(result.failure, result.detail, event);
        return {
          event,
          verified: result,
          candidate: { ...base, artifactKey: result.artifactKey, notDeliverableReason: null, requiredContentVersionIds: result.requiredContentVersionIds },
        };
      }
    }
  };

  const worker = async (): Promise<void> => {
    while (stop === null && next < events.length) {
      const index = next++;
      const event = events[index]!;
      try {
        const outcome =
          event.eventType === KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE
            ? await source.fetchKeContentVersionDelivery(event.versionId)
            : await source.fetchLearnerQuestionArtifact(event.versionId);
        results[index] = handle(event, outcome);
      } catch (err) {
        stop ??= err instanceof Error ? err : new Error(String(err));
        return;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, events.length)) }, worker));
  if (stop !== null) throw stop;
  return results as FetchedCandidate[];
}

function entryOf(decision: DeliveryDecision): DeliveryManifestEntry {
  const c = decision.candidate;
  return {
    artifactKind: c.artifactKind,
    logicalKey: c.versionId,
    visibility: visibilityForKind(c.artifactKind),
    artifactKey: c.artifactKey,
    sourceVersionId: c.versionId,
    sourcePublishSequence: c.publishSequence,
    sourceContentHash: c.contentHash,
    projectionVersion: c.artifactKind === "ke_content_version" ? KE_DELIVERY_PROJECTION_VERSION : null,
    status: decision.status,
    heldReason: decision.heldReason,
  };
}

async function readBackbone(reader: PlatformBackboneReader, view: GenerationStoreView): Promise<BackboneReadResult> {
  try {
    return await reader.readSince(view.manifest.sources.backbone ?? null);
  } catch (err) {
    if (err instanceof BackboneEnvelopeInvalidError) {
      throw new MaterializerIncidentError({ kind: "ENVELOPE_INVALID", detail: err.reason, eventType: err.eventType, eventId: err.eventId, versionId: null });
    }
    if (err instanceof BackboneVersionConflictError) {
      throw new MaterializerIncidentError({ kind: "VERSION_CONFLICT", detail: err.message, eventType: err.eventType, eventId: err.eventId, versionId: err.versionId });
    }
    if (err instanceof BackboneTransactionTooLargeError) {
      throw new MaterializerIncidentError({ kind: "BACKBONE_TRANSACTION_TOO_LARGE", detail: err.message, eventType: err.eventType, eventId: null, versionId: null });
    }
    const name = err instanceof Error ? (err as NodeJS.ErrnoException).code ?? err.name : "Error";
    throw new SourceUnavailableError(`platform event backbone unavailable (${name})`);
  }
}

/** Runs one materializer drain. Never throws for an expected outcome; see {@link MaterializeOutcome}. */
export async function materialize(deps: MaterializerDeps): Promise<MaterializeOutcome> {
  const root = deps.generationsDir;
  const now = deps.now ?? (() => new Date());
  if (!(await isDirectory(root))) return { status: "CONFIGURATION_REFUSED", reason: "the generations root does not exist" };

  let lock;
  try {
    lock = await acquireGenerationsLock(root, "materializer");
  } catch (err) {
    if (err instanceof GenerationsLockHeldError) return { status: "LOCK_HELD", reason: err.message };
    throw err;
  }

  let currentGenerationId: string | null = null;
  try {
    await removeStaleStaging(root);

    let pointer: DeliveryPointer;
    try {
      pointer = await readPointer(root);
    } catch (err) {
      if (err instanceof GenerationIntegrityError && err.code === "POINTER_MISSING") {
        return { status: "CONFIGURATION_REFUSED", reason: "the generations root holds no CURRENT.json" };
      }
      if (err instanceof GenerationIntegrityError) throw incident("CURRENT_GENERATION_INVALID", err.message);
      throw err;
    }
    if (pointer.pinned) return { status: "PINNED", generationId: null };

    let view: GenerationStoreView;
    try {
      view = await loadGeneration(root, pointer.generationSequence, pointer.manifestKey);
    } catch (err) {
      if (err instanceof GenerationIntegrityError) throw incident("CURRENT_GENERATION_INVALID", err.message);
      throw err;
    }
    currentGenerationId = view.generationId;

    let carried: CarriedCandidate[];
    try {
      carried = await carriedCandidates(root, view);
    } catch (err) {
      if (err instanceof GenerationIntegrityError) throw incident("CURRENT_GENERATION_INVALID", err.message);
      throw err;
    }
    const carriedByKey = new Map(carried.map((c) => [`${c.candidate.artifactKind}|${c.candidate.versionId}`, c]));

    const read = await readBackbone(deps.reader, view);
    const fresh: PublishedVersionEvent[] = [];
    for (const event of read.events) {
      const prior = carriedByKey.get(`${kindOfEvent(event)}|${event.versionId}`);
      if (!prior) {
        fresh.push(event);
        continue;
      }
      const p = prior.candidate;
      if (p.artifactId !== event.artifactId || p.publishSequence !== event.publishSequence || p.contentHash !== event.contentHash) {
        throw incident("VERSION_CONFLICT", "a version already in the generation was re-published with a different identity", event);
      }
    }
    if (fresh.length === 0) return { status: "NOTHING_NEW", generationId: view.generationId };

    const fetched = await fetchAll(deps.source, fresh, deps.fetchConcurrency ?? 8);

    const all: DeliveryCandidate[] = [...carried.map((c) => c.candidate), ...fetched.map((f) => f.candidate)];
    const decisions = decideDeliveryReady(all);
    for (let i = 0; i < carried.length; i++) {
      if (carried[i]!.entry.status === "READY" && decisions[i]!.status !== "READY") {
        throw incident("READY_DEMOTED", `(${carried[i]!.entry.artifactKind}, ${carried[i]!.entry.logicalKey}) would lose READY`);
      }
    }

    const materializedEntries = decisions.map(entryOf);
    for (const e of materializedEntries) {
      if (e.artifactKind === "learner_question" && e.visibility !== "secure") {
        throw incident("VISIBILITY_VIOLATION", `learner_question ${e.logicalKey} would be public`);
      }
    }
    for (const e of view.manifest.entries) {
      if ((e.artifactKind === "learner_question" || e.artifactKind === "secure_game_pool") && e.visibility !== "secure") {
        throw incident("VISIBILITY_VIOLATION", `${e.artifactKind} ${e.logicalKey} is public in the current generation`);
      }
    }

    const sequences = await listGenerationSequences(root);
    const generationSequence = Math.max(pointer.generationSequence, ...sequences) + 1;
    const builder = await GenerationBuilder.begin(root, generationSequence);
    let sealed;
    try {
      const entries: DeliveryManifestEntry[] = [];
      for (const e of view.manifest.entries) {
        if (isMaterializedKind(e.artifactKind)) continue; // re-decided below
        if (e.artifactKey !== null) await builder.putCanonical(e.visibility, await artifactTextOf(root, view, e), e.artifactKey);
        entries.push({ ...e });
      }
      for (let i = 0; i < materializedEntries.length; i++) {
        const entry = materializedEntries[i]!;
        if (entry.artifactKey !== null) {
          const text = i < carried.length ? carried[i]!.text : fetched[i - carried.length]!.verified?.canonicalText ?? null;
          if (text === null) throw new Error("materialized entry without bytes");
          await builder.putCanonical(entry.visibility, text, entry.artifactKey);
        }
        entries.push(entry);
      }
      const sources: SealInput["sources"] = {
        studyContentRevision: view.manifest.sources.studyContentRevision,
        backbone: read.cursors,
      };
      sealed = await builder.seal({
        parentManifestKey: view.manifestKey,
        createdAt: now().toISOString(),
        origin: "MATERIALIZED",
        sources,
        entries,
      });
    } catch (err) {
      await builder.abort();
      if (err instanceof GenerationIntegrityError) {
        throw incident(err.code === "VISIBILITY_VIOLATION" ? "VISIBILITY_VIOLATION" : "SEAL_FAILED", err.message);
      }
      throw err;
    }

    try {
      await loadGeneration(root, sealed.generationSequence, sealed.manifestKey);
    } catch (err) {
      if (err instanceof GenerationIntegrityError) throw incident("SEAL_FAILED", `sealed generation does not re-verify: ${err.message}`);
      throw err;
    }
    const latest = await readPointer(root);
    if (latest.pinned) return { status: "PINNED", generationId: view.generationId };
    if (latest.manifestKey !== pointer.manifestKey) throw incident("SEAL_FAILED", "the pointer moved while the generation was being built");
    await switchPointer(root, sealed, { reason: `materialized generation ${sealed.generationSequence} from the platform event backbone`, switchedAt: now().toISOString() });

    const newDecisions = decisions.slice(carried.length);
    return {
      status: "MATERIALIZED",
      generationId: sealed.generationId,
      generationSequence: sealed.generationSequence,
      manifestKey: sealed.manifestKey,
      newEntries: newDecisions.length,
      readyEntries: decisions.filter((d) => d.status === "READY").length,
      heldEntries: decisions.filter((d) => d.status === "HELD").length,
    };
  } catch (err) {
    if (err instanceof MaterializerIncidentError) {
      const incidentPath = await writeIncident(root, err.incident, currentGenerationId, now());
      return { status: "INCIDENT", incident: err.incident, incidentPath };
    }
    if (err instanceof SourceUnavailableError) return { status: "SOURCE_UNAVAILABLE", reason: err.message };
    throw err;
  } finally {
    await lock.release();
  }
}
