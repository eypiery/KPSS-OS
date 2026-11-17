/**
 * W6-E — the generation resolver: which immutable generation content-api serves right now (WAVE6_EXECUTION_BRIEF §2 T1,
 * T8; §4 W6-E). It implements W6-A's {@link GenerationStoreSource}.
 *
 *   - startup: read `<root>/CURRENT.json` and load + fully verify the generation it names (W6-A `loadCurrentGeneration`).
 *     A missing root, a missing / invalid pointer or a generation that fails verification never throws out of
 *     {@link GenerationResolver.start}: the resolver then holds NO generation, `current()` is null and `readiness()` is
 *     not ok, so content-api still listens and answers readiness 503 (never an empty catalog; W6-X0 `serve` exemption,
 *     W6-X Group 1 bite);
 *   - poll (every `pollMs`): re-read the pointer; when it names a different `(generationSequence, manifestKey)` the
 *     candidate is loaded and verified in full BEFORE an atomic in-memory swap (one reference assignment). A missing,
 *     invalid or corrupt candidate is refused: the last good generation keeps serving, the refusal is logged once per
 *     distinct candidate and counted on every attempt. A pointer that only changes `pinned` / `reason` / `switchedAt`
 *     (same generation) is adopted without reloading;
 *   - no generation is ever deleted or modified here; this module only reads.
 *
 * Metrics are counters keyed by `event` and an integrity `code` only — never a generation id, sequence, manifest key or
 * artifact key in a label (C17 / RED rules). Log lines may name the generation id (not a label).
 *
 * No database, no study-content data, no materializer import (fenced by `content-api-no-db-fence.test.ts`).
 */

import type { StructuredLogger } from "@kpss/service-core";
import { loadGeneration } from "./file-generation-store.js";
import type { GenerationReadiness, GenerationStoreSource, GenerationStoreView } from "./generation-store.js";
import { GenerationIntegrityError } from "./integrity.js";
import type { DeliveryPointer } from "./model.js";
import { readPointer } from "./pointer.js";

/** What a refusal or a swap is counted under. */
export type GenerationResolverEvent = "generation_loaded" | "generation_swapped" | "candidate_rejected" | "generation_unavailable";

/** One counter increment. `code` is a {@link GenerationIntegrityError} code or `READ_ERROR`; never an identifier. */
export interface GenerationResolverMetric {
  readonly event: GenerationResolverEvent;
  readonly code: string | null;
}

/** Deterministic counter snapshot: `"<event>"` or `"<event>:<code>"` → count. */
export type GenerationResolverMetricsSnapshot = Readonly<Record<string, number>>;

export type GenerationRefreshOutcome =
  | { readonly kind: "unchanged" }
  | { readonly kind: "pointer_updated" }
  | { readonly kind: "loaded"; readonly generationId: string }
  | { readonly kind: "swapped"; readonly from: string; readonly to: string }
  | { readonly kind: "rejected"; readonly code: string }
  | { readonly kind: "busy" }
  | { readonly kind: "stopped" };

export interface GenerationResolverOptions {
  /** The generations root (`CONTENT_GENERATIONS_DIR`, read by `config.ts` only). */
  readonly root: string;
  /** Poll interval in ms (`CONTENT_GENERATION_POLL_MS`). */
  readonly pollMs: number;
  readonly logger?: Pick<StructuredLogger, "info" | "warn" | "error">;
  /** Called on every counter increment (e.g. to forward to a metrics sink); never receives an identifier. */
  readonly onMetric?: (metric: GenerationResolverMetric) => void;
}

export interface GenerationResolver extends GenerationStoreSource {
  /** Initial load (never throws on a missing / invalid generation) and starts polling. Idempotent. */
  start(): Promise<void>;
  /** One poll cycle now (used by the timer and by tests). Never throws. */
  refresh(): Promise<GenerationRefreshOutcome>;
  /** Stops polling; the generation in memory stays as it is. Idempotent. */
  stop(): void;
  /** The pointer of the generation being served (null when none is served). */
  pointer(): DeliveryPointer | null;
  metrics(): GenerationResolverMetricsSnapshot;
}

const SILENT_LOGGER: Pick<StructuredLogger, "info" | "warn" | "error"> = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

function codeOf(err: unknown): string {
  return err instanceof GenerationIntegrityError ? err.code : "READ_ERROR";
}

/** A message that names a code only (never a file path, key or content). */
function unavailableMessage(code: string): string {
  return `no servable content generation (${code})`;
}

class FileGenerationResolver implements GenerationResolver {
  private view: GenerationStoreView | null = null;
  private servedPointer: DeliveryPointer | null = null;
  private lastFailureCode: string | null = "NOT_STARTED";
  private lastRejectedCandidate: string | null = null;
  private readonly counters = new Map<string, number>();
  private timer: NodeJS.Timeout | null = null;
  private started = false;
  private stopped = false;
  private inFlight: Promise<GenerationRefreshOutcome> | null = null;
  private readonly logger: Pick<StructuredLogger, "info" | "warn" | "error">;

  constructor(private readonly options: GenerationResolverOptions) {
    if (!Number.isSafeInteger(options.pollMs) || options.pollMs < 1) {
      throw new RangeError("generation resolver pollMs must be a positive integer");
    }
    this.logger = options.logger ?? SILENT_LOGGER;
  }

  current(): GenerationStoreView | null {
    return this.view;
  }

  readiness(): GenerationReadiness {
    if (this.view) return { ok: true };
    return { ok: false, message: unavailableMessage(this.lastFailureCode ?? "UNKNOWN") };
  }

  pointer(): DeliveryPointer | null {
    return this.servedPointer;
  }

  metrics(): GenerationResolverMetricsSnapshot {
    const out: Record<string, number> = {};
    for (const key of [...this.counters.keys()].sort()) out[key] = this.counters.get(key)!;
    return Object.freeze(out);
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.lastFailureCode = null;
    await this.refresh();
    this.schedule();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  refresh(): Promise<GenerationRefreshOutcome> {
    if (this.stopped) return Promise.resolve({ kind: "stopped" });
    if (this.inFlight) return Promise.resolve({ kind: "busy" });
    this.inFlight = this.poll().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private schedule(): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      void this.refresh().finally(() => this.schedule());
    }, this.options.pollMs);
    // the HTTP listener keeps the process alive; the poll timer alone never should
    this.timer.unref();
  }

  private count(event: GenerationResolverEvent, code: string | null): void {
    const key = code ? `${event}:${code}` : event;
    this.counters.set(key, (this.counters.get(key) ?? 0) + 1);
    try {
      this.options.onMetric?.({ event, code });
    } catch {
      // a metrics sink never affects serving
    }
  }

  private async poll(): Promise<GenerationRefreshOutcome> {
    let pointer: DeliveryPointer;
    try {
      pointer = await readPointer(this.options.root);
    } catch (err) {
      return this.reject(null, codeOf(err));
    }
    const candidate = `${pointer.generationSequence}:${pointer.manifestKey}`;
    const served = this.servedPointer;
    if (this.view && served && served.generationSequence === pointer.generationSequence && served.manifestKey === pointer.manifestKey) {
      this.lastRejectedCandidate = null;
      if (served.pinned === pointer.pinned && served.reason === pointer.reason && served.switchedAt === pointer.switchedAt &&
          served.previousManifestKey === pointer.previousManifestKey) {
        return { kind: "unchanged" };
      }
      this.servedPointer = pointer;
      this.logger.info("content_generation_pointer_updated", { pinned: pointer.pinned });
      return { kind: "pointer_updated" };
    }
    let next: GenerationStoreView;
    try {
      next = await loadGeneration(this.options.root, pointer.generationSequence, pointer.manifestKey);
    } catch (err) {
      return this.reject(candidate, codeOf(err));
    }
    if (this.stopped) return { kind: "stopped" };
    const previous = this.view;
    // the atomic in-memory swap: one reference assignment, after full verification
    this.view = next;
    this.servedPointer = pointer;
    this.lastFailureCode = null;
    this.lastRejectedCandidate = null;
    if (previous) {
      this.count("generation_swapped", null);
      this.logger.info("content_generation_swapped", { from: previous.generationId, to: next.generationId, pinned: pointer.pinned });
      return { kind: "swapped", from: previous.generationId, to: next.generationId };
    }
    this.count("generation_loaded", null);
    this.logger.info("content_generation_loaded", { generationId: next.generationId, pinned: pointer.pinned });
    return { kind: "loaded", generationId: next.generationId };
  }

  private reject(candidate: string | null, code: string): GenerationRefreshOutcome {
    const serving = this.view !== null;
    this.count(serving ? "candidate_rejected" : "generation_unavailable", code);
    const dedupeKey = `${candidate ?? "<pointer>"}:${code}`;
    if (this.lastRejectedCandidate !== dedupeKey) {
      this.lastRejectedCandidate = dedupeKey;
      if (serving) {
        this.logger.warn("content_generation_candidate_rejected", { code, keepsServing: this.view!.generationId });
      } else {
        this.logger.warn("content_generation_unavailable", { code });
      }
    }
    if (!serving) this.lastFailureCode = code;
    return { kind: "rejected", code };
  }
}

/** Creates (does not start) a resolver over one generations root. */
export function createGenerationResolver(options: GenerationResolverOptions): GenerationResolver {
  return new FileGenerationResolver(options);
}
