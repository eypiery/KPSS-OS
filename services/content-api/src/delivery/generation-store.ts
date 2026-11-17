/**
 * W6-A — the generation-store PORT and the seams W6-D, W6-E, W6-F and W6-M code against in R2 (WAVE6_EXECUTION_BRIEF
 * §3.3 "Stub-by-contract cuts", §4 W6-A):
 *
 *   - `GenerationStoreView`   one loaded, fully verified, immutable generation (in memory);
 *   - `GenerationStoreSource` what the app serves from: `current()` (null = nothing servable) + `readiness()`;
 *                             null / not ok → readiness 503 and every legacy route 503, never an empty catalog;
 *   - `ContentAppGenerationOptions` the app option W6-D merges into `ContentAppOptions`;
 *   - `staticGenerationSource(view)` a fixed source for tests;
 *   - `RegisterDeliveryRoutes` the signature W6-F's `routes/delivery.ts` exports as `registerDeliveryRoutes`.
 *
 * Types plus pure helpers (`staticGenerationSource`, `compareGenerationViews`): no I/O, no study-content import.
 */

import type { HttpServer } from "@kpss/service-core";
import type { DeliveryArtifactKind, DeliveryManifest, DeliveryManifestEntry, DeliveryVisibility } from "./model.js";

/** One verified artifact held by a loaded generation. */
export interface StoredArtifact {
  readonly artifactKey: string;
  readonly visibility: DeliveryVisibility;
  /** The exact canonical (RFC 8785) text of the file — sha256 of it is `artifactKey`. */
  readonly canonicalText: string;
  /** The parsed body (deep-frozen). */
  readonly body: unknown;
}

/** A READY manifest entry resolved to its artifact. */
export interface ResolvedArtifact {
  readonly entry: Readonly<DeliveryManifestEntry>;
  readonly artifact: StoredArtifact;
}

/** One loaded, fully verified, immutable generation. */
export interface GenerationStoreView {
  /** `"g" + generationSequence + "-" + manifestKey[0:12]` (T2). */
  readonly generationId: string;
  readonly generationSequence: number;
  readonly manifestKey: string;
  readonly manifest: Readonly<DeliveryManifest>;
  /**
   * A SERVABLE artifact of the generation by key, or null. Servable = named by at least one READY entry: bytes named
   * only by HELD entries are verified and kept but NEVER returned here (T5 — a HELD entry is never served). Public OR
   * secure: the caller still enforces visibility (a public route must refuse `visibility: "secure"`).
   */
  getArtifact(artifactKey: string): StoredArtifact | null;
  /** The READY entry for `(kind, logicalKey)` with its artifact, or null (unknown, HELD or without artifact). */
  resolve(kind: DeliveryArtifactKind, logicalKey: string): ResolvedArtifact | null;
}

export interface GenerationReadiness {
  ok: boolean;
  message?: string;
}

/** What content-api serves from (W6-E's resolver implements it; tests use {@link staticGenerationSource}). */
export interface GenerationStoreSource {
  current(): GenerationStoreView | null;
  readiness(): GenerationReadiness;
}

/** The app option W6-D merges into `ContentAppOptions`. */
export interface ContentAppGenerationOptions {
  generations?: GenerationStoreSource;
}

export interface DeliveryRouteDeps {
  generations: GenerationStoreSource;
}

/** The signature of W6-F's `registerDeliveryRoutes` (routes/delivery.ts). */
export type RegisterDeliveryRoutes = (server: HttpServer, deps: DeliveryRouteDeps) => void;

// ---------------------------------------------------------------------------------------------------------------------
// Generation comparison (pure; used by scripts/content-delivery/compare-generations.ts)
// ---------------------------------------------------------------------------------------------------------------------

export type GenerationDifferenceType = "ADDED" | "REMOVED" | "ARTIFACT_CHANGED" | "ENTRY_CHANGED";

export interface GenerationDifference {
  readonly artifactKind: DeliveryArtifactKind;
  readonly logicalKey: string;
  readonly type: GenerationDifferenceType;
  /** Entry fields whose value differs (ENTRY_CHANGED / ARTIFACT_CHANGED), e.g. `artifactKey`, `status`. */
  readonly fields: readonly string[];
  /** JSON paths (below the artifact root) whose values differ, capped at 20 (ARTIFACT_CHANGED with both bodies present). */
  readonly bodyPaths: readonly string[];
  /** Set when the difference matched a known-difference rule. */
  readonly knownReason?: string;
}

/** A difference that is expected (e.g. a re-materialized page, a held entry released) and reported apart. */
export interface KnownGenerationDifference {
  readonly artifactKind: DeliveryArtifactKind;
  /** Omitted = every logical key of the kind. */
  readonly logicalKey?: string;
  /** Omitted = every difference type. */
  readonly type?: GenerationDifferenceType;
  readonly reason: string;
}

export interface GenerationComparison {
  readonly from: string;
  readonly to: string;
  /** Unexpected differences, sorted by (artifactKind, logicalKey). Empty = the generations agree. */
  readonly differences: readonly GenerationDifference[];
  /** Differences matched by a known-difference rule. */
  readonly known: readonly GenerationDifference[];
}

const ENTRY_FIELDS = [
  "visibility",
  "artifactKey",
  "sourceVersionId",
  "sourcePublishSequence",
  "sourceContentHash",
  "projectionVersion",
  "status",
  "heldReason",
] as const;

function jsonPathsThatDiffer(a: unknown, b: unknown, where: string, out: string[], cap: number): void {
  if (out.length >= cap) return;
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${where}.length`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) jsonPathsThatDiffer(a[i], b[i], `${where}[${i}]`, out, cap);
    return;
  }
  if (isObj(a) && isObj(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    for (const k of keys) {
      if (!(k in a) || !(k in b)) out.push(`${where}.${k}`);
      else jsonPathsThatDiffer(a[k], b[k], `${where}.${k}`, out, cap);
      if (out.length >= cap) return;
    }
    return;
  }
  if (a !== b) out.push(where);
}

/** Diffs two loaded generations per `(artifactKind, logicalKey)`, splitting expected differences out. */
export function compareGenerationViews(
  from: GenerationStoreView,
  to: GenerationStoreView,
  knownDifferences: readonly KnownGenerationDifference[] = [],
): GenerationComparison {
  const key = (e: DeliveryManifestEntry) => `${e.artifactKind}\u0000${e.logicalKey}`;
  const a = new Map(from.manifest.entries.map((e) => [key(e), e]));
  const b = new Map(to.manifest.entries.map((e) => [key(e), e]));
  const all = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  const differences: GenerationDifference[] = [];
  const known: GenerationDifference[] = [];
  for (const k of all) {
    const ea = a.get(k);
    const eb = b.get(k);
    const ref = (ea ?? eb)!;
    let diff: Omit<GenerationDifference, "knownReason"> | null = null;
    if (!ea) diff = { artifactKind: ref.artifactKind, logicalKey: ref.logicalKey, type: "ADDED", fields: [], bodyPaths: [] };
    else if (!eb) diff = { artifactKind: ref.artifactKind, logicalKey: ref.logicalKey, type: "REMOVED", fields: [], bodyPaths: [] };
    else {
      const fields = ENTRY_FIELDS.filter((f) => ea[f] !== eb[f]);
      if (fields.length > 0) {
        const bodyPaths: string[] = [];
        if (fields.includes("artifactKey") && ea.artifactKey && eb.artifactKey) {
          const ba = from.getArtifact(ea.artifactKey)?.body;
          const bb = to.getArtifact(eb.artifactKey)?.body;
          if (ba !== undefined && bb !== undefined) jsonPathsThatDiffer(ba, bb, "$", bodyPaths, 20);
        }
        diff = {
          artifactKind: ref.artifactKind,
          logicalKey: ref.logicalKey,
          type: fields.includes("artifactKey") ? "ARTIFACT_CHANGED" : "ENTRY_CHANGED",
          fields,
          bodyPaths,
        };
      }
    }
    if (!diff) continue;
    const rule = knownDifferences.find(
      (r) =>
        r.artifactKind === diff!.artifactKind &&
        (r.logicalKey === undefined || r.logicalKey === diff!.logicalKey) &&
        (r.type === undefined || r.type === diff!.type),
    );
    if (rule) known.push({ ...diff, knownReason: rule.reason });
    else differences.push(diff);
  }
  return { from: from.generationId, to: to.generationId, differences, known };
}

/** A fixed source over one view (or none): readiness ok iff a view is present. */
export function staticGenerationSource(view: GenerationStoreView | null): GenerationStoreSource {
  return Object.freeze({
    current: () => view,
    readiness: (): GenerationReadiness =>
      view ? { ok: true } : { ok: false, message: "no content generation is loaded" },
  });
}
