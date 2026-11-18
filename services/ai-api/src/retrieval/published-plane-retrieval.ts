/**
 * @fileoverview W10-D — the published-plane retrieval engine behind A1's `RetrievalPort` (WAVE10 §4 W10-D, D-W10-9).
 *
 *  - Poll: every `AI_RETRIEVAL_POLL_MS` the public manifest is requested with `If-None-Match` = the ETag of the last
 *    generation this engine decided on (indexed or refused); 304 → no work. There is no `delivery_ready` event (D-W6-7).
 *  - Build of N+1: the manifest is validated (`generation-build.ts`: a server-only kind or a non-public entry refuses the
 *    generation before any artifact fetch), every READY public artifact is fetched, hash-verified, scanned for answer-key
 *    sentinels and turned into documents; only a COMPLETE build is swapped in atomically (`RETRIEVAL_INDEX_READY`).
 *  - Refusal (an integrity rule): an incident is reported, generation N keeps serving, and the refused ETag is not
 *    retried until the manifest changes. A transient failure (content-api down, a deadline, a 404 because the served
 *    generation moved on) keeps N and is retried on the next poll, with no incident.
 *  - Search: in-process only (the query is never sent anywhere). With an index → its hits (possibly none). Without one
 *    → `{ degraded: "SOURCE_UNAVAILABLE" }` when the last attempt could not reach content-api, else `NO_INDEX`.
 *
 * The persistent store of the index is TBD (D-W10-8): it lives in memory per `generationId`. The vector port is disabled
 * (engine, embedding model and reranker TBD, §AI38).
 */

import type { RetrievalPort, RetrievalSearchRequest, RetrievalSearchResult } from "../orchestration/ports.js";
import type { ContentDeliveryClient } from "./content-delivery-client.js";
import {
  GenerationRefusedError,
  extractDocuments,
  validatePublicManifest,
  verifyArtifact,
  type RetrievalIncidentCode,
  type ValidatedPublicManifest,
} from "./generation-build.js";
import { buildLexicalIndex, type LexicalIndex, type RetrievalDocumentInput } from "./lexical-index.js";

/** Bounded parallelism of the artifact fetches of one build. */
export const RETRIEVAL_FETCH_CONCURRENCY = 4;

export interface RetrievalIncident {
  readonly code: RetrievalIncidentCode;
  readonly generationId: string | null;
  readonly artifactKey: string | null;
}

export type RefreshOutcome =
  | { readonly kind: "not_modified" }
  /** A 200 for the generation that is already indexed (no rebuild). */
  | { readonly kind: "unchanged"; readonly generationId: string }
  | { readonly kind: "swapped"; readonly generationId: string; readonly documentCount: number; readonly artifactCount: number }
  | { readonly kind: "refused"; readonly generationId: string | null; readonly code: RetrievalIncidentCode }
  | { readonly kind: "unavailable" }
  | { readonly kind: "disabled" };

export type RetrievalIndexState = "RETRIEVAL_INDEX_READY" | "NO_INDEX" | "DISABLED";

export interface RetrievalIndexStatus {
  readonly state: RetrievalIndexState;
  /** The generation the index serves, or `null`. */
  readonly generationId: string | null;
  readonly documentCount: number;
  readonly lastOutcome: RefreshOutcome | null;
  readonly lastIncident: RetrievalIncident | null;
}

/** A `RetrievalPort` with its poll lifecycle. The factory never starts polling by itself; the wiring (W10-A2) does. */
export interface ManagedRetrievalPort extends RetrievalPort {
  /** Refreshes once now, then every poll interval (timer unref'd). Idempotent. */
  start(): void;
  stop(): void;
  /** One refresh (single-flight: a concurrent call joins the running one). Never throws. */
  refresh(): Promise<RefreshOutcome>;
  status(): RetrievalIndexStatus;
}

export interface PublishedPlaneRetrievalOptions {
  readonly client: ContentDeliveryClient;
  readonly pollMs: number;
  readonly onIncident?: (incident: RetrievalIncident) => void;
  readonly fetchConcurrency?: number;
}

class TransientBuildFailure extends Error {
  constructor() {
    super("The published plane was unavailable during the build.");
    this.name = "TransientBuildFailure";
  }
}

async function fetchAndExtract(
  client: ContentDeliveryClient,
  manifest: ValidatedPublicManifest,
  concurrency: number,
): Promise<{ documents: RetrievalDocumentInput[]; artifactCount: number }> {
  const { generationId, entries } = manifest;
  const bodies = new Map<string, unknown>();
  const uniqueKeys = [...new Set(entries.map((entry) => entry.artifactKey))];
  let next = 0;
  let failure: Error | null = null;

  async function worker(): Promise<void> {
    while (failure === null && next < uniqueKeys.length) {
      const key = uniqueKeys[next];
      next += 1;
      const result = await client.getArtifact(key);
      if (failure !== null) return;
      if (result.kind === "unavailable") {
        failure = new TransientBuildFailure();
        return;
      }
      if (result.kind === "invalid") {
        failure = new GenerationRefusedError("ARTIFACT_INVALID", generationId, key);
        return;
      }
      try {
        verifyArtifact(generationId, key, result.body);
      } catch (err) {
        failure = err as Error;
        return;
      }
      bodies.set(key, result.body);
    }
  }

  const workers = Math.max(1, Math.min(concurrency, uniqueKeys.length));
  await Promise.all(Array.from({ length: workers }, () => worker()));
  if (failure !== null) throw failure;

  const documents: RetrievalDocumentInput[] = [];
  for (const entry of entries) documents.push(...extractDocuments(generationId, entry, bodies.get(entry.artifactKey)));
  return { documents, artifactCount: uniqueKeys.length };
}

/** The engine. Constructing it makes no request; `refresh()` / `start()` do. */
export function createPublishedPlaneRetrieval(options: PublishedPlaneRetrievalOptions): ManagedRetrievalPort {
  const { client, pollMs } = options;
  const concurrency = options.fetchConcurrency ?? RETRIEVAL_FETCH_CONCURRENCY;
  const onIncident = options.onIncident ?? (() => undefined);

  let index: LexicalIndex | null = null;
  /** ETag of the last generation decided on (indexed, unchanged or refused); sent as `If-None-Match`. */
  let decidedEtag: string | null = null;
  let sourceUnavailable = false;
  let lastOutcome: RefreshOutcome | null = null;
  let lastIncident: RetrievalIncident | null = null;
  let inFlight: Promise<RefreshOutcome> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  function refuse(err: GenerationRefusedError, etag: string | null): RefreshOutcome {
    const incident: RetrievalIncident = Object.freeze({ code: err.code, generationId: err.generationId, artifactKey: err.artifactKey });
    lastIncident = incident;
    decidedEtag = etag;
    sourceUnavailable = false;
    try {
      onIncident(incident);
    } catch {
      // an incident sink never breaks the engine
    }
    return { kind: "refused", generationId: err.generationId, code: err.code };
  }

  async function runRefresh(): Promise<RefreshOutcome> {
    const manifestResult = await client.getManifest(decidedEtag);
    if (manifestResult.kind === "not_modified") {
      sourceUnavailable = false;
      return { kind: "not_modified" };
    }
    if (manifestResult.kind === "unavailable") {
      sourceUnavailable = true;
      return { kind: "unavailable" };
    }
    if (manifestResult.kind === "invalid") {
      return refuse(new GenerationRefusedError("MANIFEST_INVALID", null), manifestResult.etag);
    }
    const etag = manifestResult.etag;
    let manifest: ValidatedPublicManifest;
    try {
      manifest = validatePublicManifest(manifestResult.body);
    } catch (err) {
      if (err instanceof GenerationRefusedError) return refuse(err, etag);
      throw err;
    }
    if (index !== null && index.generationId === manifest.generationId) {
      decidedEtag = etag;
      sourceUnavailable = false;
      return { kind: "unchanged", generationId: manifest.generationId };
    }
    let built: { documents: RetrievalDocumentInput[]; artifactCount: number };
    try {
      built = await fetchAndExtract(client, manifest, concurrency);
    } catch (err) {
      if (err instanceof GenerationRefusedError) return refuse(err, etag);
      if (err instanceof TransientBuildFailure) {
        sourceUnavailable = true;
        return { kind: "unavailable" };
      }
      throw err;
    }
    const nextIndex = buildLexicalIndex(manifest.generationId, built.documents, built.artifactCount);
    index = nextIndex; // the atomic swap: one reference assignment of a complete, immutable index
    decidedEtag = etag;
    sourceUnavailable = false;
    return { kind: "swapped", generationId: nextIndex.generationId, documentCount: nextIndex.documentCount, artifactCount: nextIndex.artifactCount };
  }

  function refresh(): Promise<RefreshOutcome> {
    if (inFlight) return inFlight;
    inFlight = runRefresh()
      .catch((): RefreshOutcome => {
        // An unexpected failure (a programming error) is treated as transient: N keeps serving.
        sourceUnavailable = true;
        return { kind: "unavailable" };
      })
      .then((outcome) => {
        lastOutcome = outcome;
        inFlight = null;
        return outcome;
      });
    return inFlight;
  }

  return {
    async search(request: RetrievalSearchRequest): Promise<RetrievalSearchResult> {
      const current = index;
      if (current === null) return { degraded: sourceUnavailable ? "SOURCE_UNAVAILABLE" : "NO_INDEX" };
      const hits = current.search({ text: request.text, limit: request.limit }).map((hit) =>
        Object.freeze({ generationId: current.generationId, artifactKey: hit.document.artifactKey, snippet: hit.document.snippet }),
      );
      return { hits };
    },
    start(): void {
      if (timer !== null) return;
      void refresh();
      timer = setInterval(() => void refresh(), pollMs);
      timer.unref?.();
    },
    stop(): void {
      if (timer === null) return;
      clearInterval(timer);
      timer = null;
    },
    refresh,
    status(): RetrievalIndexStatus {
      return {
        state: index === null ? "NO_INDEX" : "RETRIEVAL_INDEX_READY",
        generationId: index?.generationId ?? null,
        documentCount: index?.documentCount ?? 0,
        lastOutcome,
        lastIncident,
      };
    },
  };
}
