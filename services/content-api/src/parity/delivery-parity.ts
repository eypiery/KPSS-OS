/**
 * W6-P — delivery-ready reconciliation (WAVE6_EXECUTION_BRIEF §4 "W6-P"; §2 T1 / T2 / T5 / T9; §1 C3 / C7 / C24 / C25;
 * D-W6-2 / D-W6-13; §7 R1-4 / R1-6(b) / R1-7).
 *
 * Compares a **PublishedSet** (what the owners published: one entry per version id with its `contentHash`, read from the
 * backbone `envelope` column by `published-set-reader.ts`) with a **DeliveryReadySet** (one sealed generation read RAW
 * from disk by {@link readDeliveryReadySet}) and lists every disagreement as a finding naming its key:
 *
 *   - missing (published, no entry) / extra (entry, nothing of that artifact published) / draft (entry for an artifact
 *     that IS published, but for a version id that is not) / kind or provenance mismatch;
 *   - every artifact's sha256 recomputed over its RAW bytes (and its canonical form checked); every manifest entry
 *     resolves to a file in the folder its visibility selects; orphan files; visibility per kind;
 *   - every `sourceContentHash` equal to the published event's `contentHash` (READY and HELD alike);
 *   - `findForbiddenLearnerKeys` + the leak-canary sentinel scan empty on every public artifact and every learner
 *     question artifact;
 *   - `ke_content_version`: the stored response is a valid owner response for its entry, `deliveryHash` recomputes from
 *     `deliveryBody`, `deliveryProjectionVersion` is `ke-delivery-v1`, every delivered assessment has `edges: []` (C7);
 *   - `learner_question`: secure (a public one is a finding), and the rebuilt `QuestionBankPublishedQuestionBody` hashes
 *     to `sourceContentHash` (C24);
 *   - pages: every resolved block CV is published as a version of the block it is listed under
 *     (`PAGE_BLOCK_BINDING_MISMATCH` otherwise) and delivered READY in the same generation (T5 closure); a resolved
 *     block CV that is not the LATEST published CV of that block (by per-artifact `publishSequence`) is the known
 *     difference `TRACKING_RESOLVED_AT_MATERIALIZATION` (C7), never drift.
 *
 * HELD entries are listed with their reasons and are NOT counted as missing. P never re-projects KE source blocks: its
 * inputs hold no source body (C3, D-W6-2); projection ≡ source is W6-K / W6-S evidence.
 *
 * Pure except {@link readDeliveryReadySet} (file reads only). No env read, no network, no database.
 */

import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import {
  findForbiddenLearnerKeys,
  isKeGetContentVersionDeliveryResponse,
  isQuestionBankGetLearnerQuestionArtifactResponse,
  keCanonicalJson,
  keCompareUtf16,
  keDeliveryHashInput,
  keParseStrictJson,
  rebuildQuestionBankPublishedQuestionBody,
} from "@kpss/contracts";
import { isSha256Hex, sha256HexOfBytes, sha256HexOfText } from "../delivery/artifact-key.js";
import { GenerationIntegrityError, validateManifest } from "../delivery/integrity.js";
import {
  DELIVERY_ARTIFACT_KINDS,
  KE_DELIVERY_PROJECTION_VERSION,
  visibilityForKind,
  type DeliveryArtifactKind,
  type DeliveryManifest,
  type DeliveryManifestEntry,
  type DeliveryVisibility,
} from "../delivery/model.js";
import { MANIFEST_FILE_NAME, PUBLIC_ARTIFACT_DIR, SECURE_ARTIFACT_DIR, generationDir, readPointer } from "../delivery/pointer.js";
import type { PublishedSet, PublishedVersion } from "./published-set-reader.js";

export const DELIVERY_PARITY_REPORT_VERSION = "w6-delivery-parity.v1" as const;

/** The known difference a page resolved against an older (then-latest) block CV earns (C7). */
export const TRACKING_RESOLVED_AT_MATERIALIZATION = "TRACKING_RESOLVED_AT_MATERIALIZATION" as const;

export const DELIVERY_PARITY_FINDING_CODES = [
  // published-set side (from published-set-reader.ts)
  "INVALID_ENVELOPE",
  "PUBLISHED_VERSION_CONFLICT",
  // generation level
  "MANIFEST_INVALID",
  "MANIFEST_KEY_MISMATCH",
  "ORPHAN_ARTIFACT",
  // set comparison
  "MISSING",
  "EXTRA",
  "DRAFT",
  "KIND_MISMATCH",
  "VERSION_HASH_MISMATCH",
  "PUBLISH_SEQUENCE_MISMATCH",
  // per entry / artifact
  "DANGLING_ENTRY",
  "ARTIFACT_HASH_MISMATCH",
  "ARTIFACT_NOT_CANONICAL",
  "VISIBILITY_VIOLATION",
  "PUBLIC_LEARNER_QUESTION",
  "FORBIDDEN_KEY",
  "SENTINEL_VALUE",
  "ARTIFACT_SHAPE_INVALID",
  "ARTIFACT_PROVENANCE_MISMATCH",
  "PROJECTION_VERSION_MISMATCH",
  "DELIVERY_HASH_MISMATCH",
  "ASSESSMENT_EDGES_NOT_EMPTY",
  "LEARNER_QUESTION_HASH_MISMATCH",
  // page closure (T5)
  "PAGE_BLOCK_UNPUBLISHED",
  "PAGE_BLOCK_NOT_READY",
  "PAGE_BLOCK_BINDING_MISMATCH",
] as const;
export type DeliveryParityFindingCode = (typeof DELIVERY_PARITY_FINDING_CODES)[number];

export interface DeliveryParityFinding {
  readonly code: DeliveryParityFindingCode;
  /** The manifest artifact kind, or null for a finding outside any entry (an envelope, an orphan file, the manifest). */
  readonly artifactKind: DeliveryArtifactKind | null;
  /** The key the finding is about: a version id (entries / published versions), an artifact key, an event id. */
  readonly key: string;
  /** Short, content-free explanation (paths and ids only, never artifact text). */
  readonly detail: string;
}

export interface DeliveryParityHeldEntry {
  readonly artifactKind: DeliveryArtifactKind;
  readonly logicalKey: string;
  readonly heldReason: string;
  /** True when the PublishedSet holds this version (a HELD entry for a published version is NOT missing). */
  readonly published: boolean;
}

export interface DeliveryParityKnownDifference {
  readonly reason: typeof TRACKING_RESOLVED_AT_MATERIALIZATION;
  /** The page CV. */
  readonly pageContentVersionId: string;
  readonly blockId: string;
  readonly resolvedContentVersionId: string;
  readonly latestPublishedContentVersionId: string;
}

export interface DeliveryParityReport {
  readonly reportVersion: typeof DELIVERY_PARITY_REPORT_VERSION;
  readonly status: "CLEAN" | "FINDINGS";
  readonly generation: {
    readonly generationSequence: number;
    /** sha256 of the manifest's raw bytes. */
    readonly manifestKey: string;
    /** The pointer's manifestKey when the generation was read through `CURRENT.json`, else null. */
    readonly pointerManifestKey: string | null;
    readonly entryCount: number;
  };
  readonly published: {
    readonly eventCount: number;
    readonly keContentVersions: number;
    readonly questionVersions: number;
  };
  readonly counts: {
    readonly readyMaterialized: number;
    readonly held: number;
    readonly baseline: number;
    readonly findings: number;
    readonly knownDifferences: number;
  };
  /** Sorted by (code, artifactKind, key, detail). */
  readonly findings: readonly DeliveryParityFinding[];
  /** Sorted by (artifactKind, logicalKey). */
  readonly held: readonly DeliveryParityHeldEntry[];
  /** Sorted by (pageContentVersionId, blockId). */
  readonly knownDifferences: readonly DeliveryParityKnownDifference[];
}

/** One sealed generation as RAW bytes (nothing verified yet: verification is the reconciliation's job). */
export interface DeliveryReadySet {
  readonly generationSequence: number;
  /** The raw bytes of `manifest.json`. */
  readonly manifestBytes: Uint8Array;
  /** The pointer's `manifestKey` when read through `CURRENT.json`, else null. */
  readonly pointerManifestKey: string | null;
  /** Raw artifact files by visibility folder: file stem (expected sha256) → bytes. Non-`<64 hex>.json` names are kept verbatim. */
  readonly files: Readonly<Record<DeliveryVisibility, ReadonlyMap<string, Uint8Array>>>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Reading a generation raw
// ---------------------------------------------------------------------------------------------------------------------

const ARTIFACT_FILE = /^([0-9a-f]{64})\.json$/;

async function readFolder(dir: string): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>();
  let names: string[];
  try {
    if (!(await stat(dir)).isDirectory()) return out;
    names = (await readdir(dir, { withFileTypes: true })).filter((d) => d.isFile()).map((d) => d.name);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return out;
    throw err;
  }
  for (const name of names.sort()) {
    const m = ARTIFACT_FILE.exec(name);
    out.set(m ? m[1]! : name, await readFile(path.join(dir, name)));
  }
  return out;
}

/**
 * Reads one generation RAW: with `generationSequence` omitted, the one `<root>/CURRENT.json` names (its `manifestKey` is
 * kept for the MANIFEST_KEY_MISMATCH check). Throws when the pointer (if used) or `manifest.json` cannot be read — a
 * generation that is not on disk cannot be reconciled (the CLI's own refusal), never an empty CLEAN set.
 */
export async function readDeliveryReadySet(root: string, generationSequence?: number): Promise<DeliveryReadySet> {
  let sequence = generationSequence;
  let pointerManifestKey: string | null = null;
  if (sequence === undefined) {
    const pointer = await readPointer(root);
    sequence = pointer.generationSequence;
    pointerManifestKey = pointer.manifestKey;
  }
  const dir = generationDir(root, sequence);
  let manifestBytes: Uint8Array;
  try {
    manifestBytes = await readFile(path.join(dir, MANIFEST_FILE_NAME));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new GenerationIntegrityError("GENERATION_MISSING", `generation ${sequence} has no ${MANIFEST_FILE_NAME}`);
    }
    throw err;
  }
  return {
    generationSequence: sequence,
    manifestBytes,
    pointerManifestKey,
    files: {
      public: await readFolder(path.join(dir, PUBLIC_ARTIFACT_DIR)),
      secure: await readFolder(path.join(dir, SECURE_ARTIFACT_DIR)),
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Reconciliation
// ---------------------------------------------------------------------------------------------------------------------

/** Mirror of the leak-canary marker (`DeliveryScan.SENTINEL_MARKER` / `KE_DELIVERY_SENTINEL_MARKER`), ASCII case-insensitive. */
const SENTINEL_RE = /LEAK-CANARY/i;

/** Every key or string value carrying the leak-canary marker, as JSON paths. */
export function findSentinelPaths(value: unknown): string[] {
  const hits: string[] = [];
  const walk = (node: unknown, where: string): void => {
    if (Array.isArray(node)) {
      node.forEach((child, i) => walk(child, `${where}[${i}]`));
    } else if (node && typeof node === "object") {
      for (const [key, child] of Object.entries(node)) {
        if (SENTINEL_RE.test(key)) hits.push(`${where}.${key}`);
        walk(child, `${where}.${key}`);
      }
    } else if (typeof node === "string" && SENTINEL_RE.test(node)) {
      hits.push(where);
    }
  };
  walk(value, "$");
  return hits;
}

const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

type ParsedArtifact = { ok: true; value: unknown } | { ok: false; why: "hash" | "canonical" };

function parseArtifact(key: string, bytes: Uint8Array): ParsedArtifact {
  if (sha256HexOfBytes(bytes) !== key) return { ok: false, why: "hash" };
  try {
    const text = UTF8.decode(bytes);
    const value = keParseStrictJson(text);
    if (keCanonicalJson(value) !== text) return { ok: false, why: "canonical" };
    return { ok: true, value };
  } catch {
    return { ok: false, why: "canonical" };
  }
}

const MATERIALIZED_KINDS: ReadonlySet<DeliveryArtifactKind> = new Set(["ke_content_version", "learner_question"]);

function kindForEvent(v: PublishedVersion): DeliveryArtifactKind {
  return v.eventType === "knowledge_engine.content_version.published" ? "ke_content_version" : "learner_question";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compareFindings(a: DeliveryParityFinding, b: DeliveryParityFinding): number {
  return (
    keCompareUtf16(a.code, b.code) ||
    keCompareUtf16(a.artifactKind ?? "", b.artifactKind ?? "") ||
    keCompareUtf16(a.key, b.key) ||
    keCompareUtf16(a.detail, b.detail)
  );
}

/** Reconciles a PublishedSet against one sealed generation. Deterministic: same inputs → identical report. */
export function reconcileDelivery(published: PublishedSet, ready: DeliveryReadySet): DeliveryParityReport {
  const findings: DeliveryParityFinding[] = [...published.findings];
  const held: DeliveryParityHeldEntry[] = [];
  const known: DeliveryParityKnownDifference[] = [];
  const add = (code: DeliveryParityFindingCode, artifactKind: DeliveryArtifactKind | null, key: string, detail: string) =>
    findings.push({ code, artifactKind, key, detail });

  const manifestKey = sha256HexOfBytes(ready.manifestBytes);
  if (ready.pointerManifestKey !== null && ready.pointerManifestKey !== manifestKey) {
    add("MANIFEST_KEY_MISMATCH", null, manifestKey, `pointer names ${ready.pointerManifestKey}`);
  }

  const publishedCounts = {
    eventCount: published.eventCount,
    keContentVersions: [...published.versions.values()].filter((v) => kindForEvent(v) === "ke_content_version").length,
    questionVersions: [...published.versions.values()].filter((v) => kindForEvent(v) === "learner_question").length,
  };

  let manifest: DeliveryManifest | null = null;
  const parsedManifest = parseArtifact(manifestKey, ready.manifestBytes);
  if (!parsedManifest.ok) {
    add("MANIFEST_INVALID", null, manifestKey, "manifest.json is not canonical strict JSON");
  } else {
    // Lenient pre-pass so a visibility defect names its entry key even though validateManifest refuses the whole manifest.
    const rawEntries = isRecord(parsedManifest.value) && Array.isArray(parsedManifest.value.entries) ? parsedManifest.value.entries : [];
    for (const raw of rawEntries) {
      if (!isRecord(raw) || typeof raw.artifactKind !== "string" || typeof raw.logicalKey !== "string") continue;
      const kind = raw.artifactKind as DeliveryArtifactKind;
      if (!DELIVERY_ARTIFACT_KINDS.includes(kind)) continue;
      if (raw.visibility !== visibilityForKind(kind)) {
        add(kind === "learner_question" ? "PUBLIC_LEARNER_QUESTION" : "VISIBILITY_VIOLATION", kind, raw.logicalKey, `entry visibility ${String(raw.visibility)}`);
      }
    }
    try {
      manifest = validateManifest(parsedManifest.value);
      if (manifest.generationSequence !== ready.generationSequence) {
        add("MANIFEST_INVALID", null, manifestKey, `manifest names generation ${manifest.generationSequence}, read as ${ready.generationSequence}`);
      }
    } catch (err) {
      // A structurally invalid manifest is reported as such and its entries are not trusted any further.
      add("MANIFEST_INVALID", null, manifestKey, err instanceof Error ? err.message : String(err));
      manifest = null;
    }
  }

  if (manifest === null) {
    // Nothing can be reconciled against an untrusted manifest: every published version is unaccounted for.
    for (const v of published.versions.values()) add("MISSING", kindForEvent(v), v.versionId, "manifest is invalid");
    return finish(ready, manifestKey, 0, publishedCounts, findings, held, known, { readyMaterialized: 0, baseline: 0 });
  }

  // --- pass 1: artifacts per entry (hash, canonical form, folder, scans) -------------------------------------------
  const referenced: Record<DeliveryVisibility, Set<string>> = { public: new Set(), secure: new Set() };
  const bodyByEntry = new Map<DeliveryManifestEntry, unknown>();
  for (const entry of manifest.entries) {
    const kind = entry.artifactKind;
    if (entry.artifactKey === null) continue;
    const key = entry.artifactKey;
    const other: DeliveryVisibility = entry.visibility === "public" ? "secure" : "public";
    const bytes = ready.files[entry.visibility].get(key);
    if (bytes === undefined) {
      if (ready.files[other].has(key)) {
        add(kind === "learner_question" && other === "public" ? "PUBLIC_LEARNER_QUESTION" : "VISIBILITY_VIOLATION", kind, entry.logicalKey, `artifact ${key} is stored in the ${other} folder`);
        referenced[other].add(key);
      } else {
        add("DANGLING_ENTRY", kind, entry.logicalKey, `artifact ${key} is not on disk (${entry.status})`);
      }
      continue;
    }
    referenced[entry.visibility].add(key);
    const parsed = parseArtifact(key, bytes);
    if (!parsed.ok) {
      add(parsed.why === "hash" ? "ARTIFACT_HASH_MISMATCH" : "ARTIFACT_NOT_CANONICAL", kind, entry.logicalKey, `artifact ${key}`);
      continue;
    }
    bodyByEntry.set(entry, parsed.value);
    // learner-facing scans: every public artifact, and every learner question artifact (a learner artifact, secure in Wave 6)
    if (entry.visibility === "public" || kind === "learner_question") {
      const forbidden = findForbiddenLearnerKeys(parsed.value);
      if (forbidden.length > 0) add("FORBIDDEN_KEY", kind, entry.logicalKey, `artifact ${key}: ${forbidden.slice(0, 10).join(", ")}`);
      const sentinels = findSentinelPaths(parsed.value);
      if (sentinels.length > 0) add("SENTINEL_VALUE", kind, entry.logicalKey, `artifact ${key}: ${sentinels.slice(0, 10).join(", ")}`);
    }
  }
  for (const visibility of ["public", "secure"] as const) {
    for (const [stem] of ready.files[visibility]) {
      if (!referenced[visibility].has(stem)) {
        add("ORPHAN_ARTIFACT", null, stem, `${visibility === "public" ? PUBLIC_ARTIFACT_DIR : SECURE_ARTIFACT_DIR}/${isSha256Hex(stem) ? `${stem}.json` : stem} is named by no entry`);
      }
    }
  }

  // --- pass 2: set comparison + per-kind artifact checks -----------------------------------------------------------
  const materializedEntries = manifest.entries.filter((e) => MATERIALIZED_KINDS.has(e.artifactKind));
  const entryByVersion = new Map<string, DeliveryManifestEntry>();
  for (const e of materializedEntries) entryByVersion.set(e.logicalKey, e);
  const publishedAggregates = new Set([...published.versions.values()].map((v) => `${kindForEvent(v)}\u0000${v.aggregateId}`));
  const readyKe = new Set(materializedEntries.filter((e) => e.artifactKind === "ke_content_version" && e.status === "READY").map((e) => e.logicalKey));
  let readyMaterialized = 0;

  for (const v of published.versions.values()) {
    const expectedKind = kindForEvent(v);
    const entry = entryByVersion.get(v.versionId);
    if (!entry) {
      add("MISSING", expectedKind, v.versionId, `published (${v.eventType} seq ${v.publishSequence}) but not in generation ${ready.generationSequence}`);
    } else if (entry.artifactKind !== expectedKind) {
      add("KIND_MISMATCH", entry.artifactKind, v.versionId, `published as ${v.eventType}`);
    }
  }

  for (const entry of materializedEntries) {
    const kind = entry.artifactKind;
    const v = published.versions.get(entry.logicalKey);
    const body = bodyByEntry.get(entry);
    if (entry.status === "HELD") held.push({ artifactKind: kind, logicalKey: entry.logicalKey, heldReason: entry.heldReason ?? "", published: v !== undefined });
    else readyMaterialized++;

    if (!v) {
      const aggregate = aggregateOf(kind, body);
      const draft = aggregate !== null && publishedAggregates.has(`${kind}\u0000${aggregate}`);
      add(draft ? "DRAFT" : "EXTRA", kind, entry.logicalKey, draft ? `version of published artifact ${aggregate} is not published` : `no published event for this version (${entry.status})`);
    } else if (kindForEvent(v) === kind) {
      if (entry.sourceContentHash !== v.contentHash) add("VERSION_HASH_MISMATCH", kind, entry.logicalKey, "entry sourceContentHash differs from the published contentHash");
      if (entry.sourcePublishSequence !== v.publishSequence) add("PUBLISH_SEQUENCE_MISMATCH", kind, entry.logicalKey, `entry ${entry.sourcePublishSequence}, published ${v.publishSequence}`);
    }
    if (body === undefined) continue;
    if (kind === "ke_content_version") checkKeArtifact(entry, body, v, published, readyKe, add, known);
    else checkLearnerQuestion(entry, body, v, add);
  }

  const baseline = manifest.entries.length - materializedEntries.length;
  return finish(ready, manifestKey, manifest.entries.length, publishedCounts, findings, held, known, { readyMaterialized, baseline });
}

type AddFinding = (code: DeliveryParityFindingCode, kind: DeliveryArtifactKind | null, key: string, detail: string) => void;

/** The owner aggregate an artifact belongs to (KE artifactId / QB questionId), or null when the body does not say. */
function aggregateOf(kind: DeliveryArtifactKind, body: unknown): string | null {
  if (!isRecord(body)) return null;
  const id = kind === "ke_content_version" ? body.artifactId : kind === "learner_question" ? body.questionId : null;
  return typeof id === "string" ? id : null;
}

function checkKeArtifact(
  entry: DeliveryManifestEntry,
  body: unknown,
  v: PublishedVersion | undefined,
  published: PublishedSet,
  readyKe: ReadonlySet<string>,
  add: AddFinding,
  known: DeliveryParityKnownDifference[],
): void {
  const kind = entry.artifactKind;
  const key = entry.logicalKey;
  if (entry.projectionVersion !== KE_DELIVERY_PROJECTION_VERSION) add("PROJECTION_VERSION_MISMATCH", kind, key, `entry projectionVersion ${String(entry.projectionVersion)}`);
  if (isRecord(body) && body.deliveryProjectionVersion !== KE_DELIVERY_PROJECTION_VERSION) {
    add("PROJECTION_VERSION_MISMATCH", kind, key, `artifact deliveryProjectionVersion ${String(body.deliveryProjectionVersion)}`);
  }
  // deliveryHash recomputed from deliveryBody (independent of the shape check, so a wrong hash is always named)
  if (isRecord(body) && "deliveryBody" in body) {
    let recomputed: string | null = null;
    try {
      recomputed = sha256HexOfText(keDeliveryHashInput(body.deliveryBody));
    } catch {
      recomputed = null;
    }
    if (recomputed === null || recomputed !== body.deliveryHash) add("DELIVERY_HASH_MISMATCH", kind, key, "deliveryHash does not recompute from deliveryBody");
  }
  if (!isKeGetContentVersionDeliveryResponse(body)) {
    add("ARTIFACT_SHAPE_INVALID", kind, key, "not a valid knowledgeEngine.getContentVersionDelivery v1 response");
    return;
  }
  if (body.contentVersionId !== key) add("ARTIFACT_PROVENANCE_MISMATCH", kind, key, `artifact contentVersionId ${body.contentVersionId}`);
  if (body.contentHash !== entry.sourceContentHash) add("ARTIFACT_PROVENANCE_MISMATCH", kind, key, "artifact contentHash differs from entry sourceContentHash");
  if (body.publishSequence !== entry.sourcePublishSequence) add("ARTIFACT_PROVENANCE_MISMATCH", kind, key, "artifact publishSequence differs from entry sourcePublishSequence");
  if (v && (body.artifactId !== v.aggregateId || (v.keArtifactKind !== null && body.artifactKind !== v.keArtifactKind))) {
    add("ARTIFACT_PROVENANCE_MISMATCH", kind, key, "artifact artifactId / artifactKind differ from the published event");
  }
  if (body.artifactKind === "block") {
    const block = body.deliveryBody as { type?: unknown; body?: unknown };
    if (block.type === "assessment") {
      const edges = isRecord(block.body) ? block.body.edges : undefined;
      if (!Array.isArray(edges) || edges.length !== 0) add("ASSESSMENT_EDGES_NOT_EMPTY", kind, key, "a delivered assessment must carry edges: [] (C7)");
    }
  }
  if (body.artifactKind === "page" && entry.status === "READY") {
    for (const rb of body.resolvedBlocks) {
      const blockVersion = published.versions.get(rb.contentVersionId);
      if (!blockVersion) {
        add("PAGE_BLOCK_UNPUBLISHED", kind, key, `resolved block CV ${rb.contentVersionId} (block ${rb.blockId}) is not published`);
        continue;
      }
      // the resolved CV must be a version OF the block it is listed under; a CV of another block / of a concept / of a
      // page is drift, never the TRACKING known difference (which only covers an older CV of the SAME block)
      if (blockVersion.keArtifactKind !== "block" || blockVersion.aggregateId !== rb.blockId) {
        add(
          "PAGE_BLOCK_BINDING_MISMATCH",
          kind,
          key,
          `resolved CV ${rb.contentVersionId} is published for ${blockVersion.keArtifactKind ?? "learner_question"} ${blockVersion.aggregateId}, not block ${rb.blockId}`,
        );
        continue;
      }
      if (!readyKe.has(rb.contentVersionId)) add("PAGE_BLOCK_NOT_READY", kind, key, `resolved block CV ${rb.contentVersionId} has no READY entry in this generation`);
      const latest = published.latestKeByArtifact.get(rb.blockId);
      if (latest && latest.versionId !== rb.contentVersionId) {
        known.push({
          reason: TRACKING_RESOLVED_AT_MATERIALIZATION,
          pageContentVersionId: key,
          blockId: rb.blockId,
          resolvedContentVersionId: rb.contentVersionId,
          latestPublishedContentVersionId: latest.versionId,
        });
      }
    }
  }
}

function checkLearnerQuestion(entry: DeliveryManifestEntry, body: unknown, v: PublishedVersion | undefined, add: AddFinding): void {
  const kind = entry.artifactKind;
  const key = entry.logicalKey;
  if (!isQuestionBankGetLearnerQuestionArtifactResponse(body)) {
    add("ARTIFACT_SHAPE_INVALID", kind, key, "not a valid questionBank.getLearnerQuestionArtifact v1 response");
    return;
  }
  if (body.questionVersionId !== key) add("ARTIFACT_PROVENANCE_MISMATCH", kind, key, `artifact questionVersionId ${body.questionVersionId}`);
  if (body.contentHash !== entry.sourceContentHash) add("ARTIFACT_PROVENANCE_MISMATCH", kind, key, "artifact contentHash differs from entry sourceContentHash");
  if (body.publishSequence !== entry.sourcePublishSequence) add("ARTIFACT_PROVENANCE_MISMATCH", kind, key, "artifact publishSequence differs from entry sourcePublishSequence");
  if (v && body.questionId !== v.aggregateId) add("ARTIFACT_PROVENANCE_MISMATCH", kind, key, "artifact questionId differs from the published event");
  let rebuilt: string | null = null;
  try {
    rebuilt = sha256HexOfText(keCanonicalJson(rebuildQuestionBankPublishedQuestionBody(body)));
  } catch {
    rebuilt = null;
  }
  if (rebuilt === null || rebuilt !== entry.sourceContentHash) {
    add("LEARNER_QUESTION_HASH_MISMATCH", kind, key, "the rebuilt QuestionBankPublishedQuestionBody does not hash to sourceContentHash (C24)");
  }
}

function finish(
  ready: DeliveryReadySet,
  manifestKey: string,
  entryCount: number,
  publishedCounts: DeliveryParityReport["published"],
  findings: DeliveryParityFinding[],
  held: DeliveryParityHeldEntry[],
  known: DeliveryParityKnownDifference[],
  extra: { readyMaterialized: number; baseline: number },
): DeliveryParityReport {
  findings.sort(compareFindings);
  held.sort((a, b) => keCompareUtf16(a.artifactKind, b.artifactKind) || keCompareUtf16(a.logicalKey, b.logicalKey));
  known.sort((a, b) => keCompareUtf16(a.pageContentVersionId, b.pageContentVersionId) || keCompareUtf16(a.blockId, b.blockId));
  return {
    reportVersion: DELIVERY_PARITY_REPORT_VERSION,
    status: findings.length === 0 ? "CLEAN" : "FINDINGS",
    generation: {
      generationSequence: ready.generationSequence,
      manifestKey,
      pointerManifestKey: ready.pointerManifestKey,
      entryCount,
    },
    published: publishedCounts,
    counts: {
      readyMaterialized: extra.readyMaterialized,
      held: held.length,
      baseline: extra.baseline,
      findings: findings.length,
      knownDifferences: known.length,
    },
    findings,
    held,
    knownDifferences: known,
  };
}

/** The deterministic report text (stable member order, 2-space indent, trailing newline). */
export function formatDeliveryParityReport(report: DeliveryParityReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
