/**
 * W6-A — write artifacts, seal a generation, swap the pointer (WAVE6_EXECUTION_BRIEF §2 T1/T2/T8, §4 W6-A).
 *
 *   - artifacts are content-addressed and PUT-IF-ABSENT: the same key with the same bytes is a no-op; the same key with
 *     different bytes is refused (`ARTIFACT_HASH_CONFLICT`, e.g. a tampered or non-canonical file already on disk);
 *   - a generation is built in a private staging directory and SEALED by writing its canonical `manifest.json` and then
 *     renaming the staging directory to `<root>/<seq 6 digits>` — a sealed generation is never modified, an existing
 *     sequence is never overwritten (`GENERATION_EXISTS`), and a manifest that would make a `secure_game_pool` /
 *     `learner_question` entry public is refused (`VISIBILITY_VIOLATION`, D-W6-13);
 *   - the pointer `<root>/CURRENT.json` is swapped by write-temp + atomic rename (readers see the old or the new
 *     pointer, never a torn one).
 *
 * No study-content import; callers (the g0 builder, the materializer, tests) hand in artifact bodies.
 *
 * SINGLE-WRITER PRECONDITION: sealing a sequence, swapping the pointer and {@link removeStaleStaging} assume ONE writer
 * per root at a time. The library does not take that lock itself — the caller (W6-M's materializer, W6-E's rollback)
 * must hold its O_EXCL lockfile (T4) around `begin` → `seal` → `switchPointer`, and may call `removeStaleStaging` only
 * at startup or under that same lock. Without the lock two writers racing for one sequence are still never allowed to
 * replace each other's sealed generation (the final rename surfaces the clash as `GENERATION_EXISTS`), but a concurrent
 * `removeStaleStaging` would delete a live writer's staging directory.
 */

import { randomBytes } from "node:crypto";
import { mkdir, open, readFile, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { artifactKeyOf, canonicalText, generationIdOf, manifestKeyOf, sha256HexOfText } from "./artifact-key.js";
import { GenerationIntegrityError, compareEntries, validateManifest } from "./integrity.js";
import {
  DELIVERY_MANIFEST_VERSION,
  DELIVERY_POINTER_VERSION,
  visibilityForKind,
  type DeliveryArtifactKind,
  type DeliveryEntryStatus,
  type DeliveryManifest,
  type DeliveryManifestEntry,
  type DeliveryManifestOrigin,
  type DeliveryManifestSources,
  type DeliveryPointer,
  type DeliveryVisibility,
} from "./model.js";
import {
  MANIFEST_FILE_NAME,
  POINTER_FILE_NAME,
  PUBLIC_ARTIFACT_DIR,
  SECURE_ARTIFACT_DIR,
  generationDir,
  generationDirName,
  pointerPath,
  readPointer,
  validatePointer,
  withSharingRetry,
} from "./pointer.js";

const folderOf = (visibility: DeliveryVisibility) => (visibility === "public" ? PUBLIC_ARTIFACT_DIR : SECURE_ARTIFACT_DIR);

async function exists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw err;
  }
}

async function writeDurably(file: string, text: string, flag: "wx" | "w"): Promise<void> {
  const handle = await open(file, flag);
  try {
    await handle.writeFile(text, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export interface PutArtifactResult {
  artifactKey: string;
  /** false when an identical file was already present (put-if-absent no-op). */
  written: boolean;
}

/**
 * Put-if-absent of one canonical artifact text into `<generationDirectory>/<artifacts|secure>/<key>.json`.
 * `expectedKey` (optional) must equal sha256(text).
 */
export async function putCanonicalArtifact(
  generationDirectory: string,
  visibility: DeliveryVisibility,
  text: string,
  expectedKey?: string,
): Promise<PutArtifactResult> {
  const artifactKey = sha256HexOfText(text);
  if (expectedKey !== undefined && expectedKey !== artifactKey) {
    throw new GenerationIntegrityError("ARTIFACT_HASH_MISMATCH", `artifact text does not hash to ${expectedKey}`);
  }
  const dir = path.join(generationDirectory, folderOf(visibility));
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${artifactKey}.json`);
  try {
    await writeDurably(file, text, "wx");
    return { artifactKey, written: true };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
  }
  const present = await readFile(file, "utf8");
  if (present !== text) {
    throw new GenerationIntegrityError("ARTIFACT_HASH_CONFLICT", `${folderOf(visibility)}/${artifactKey}.json already holds different bytes`);
  }
  return { artifactKey, written: false };
}

/** Put-if-absent of one artifact body (canonicalized with RFC 8785). */
export async function putArtifact(generationDirectory: string, visibility: DeliveryVisibility, body: unknown): Promise<PutArtifactResult> {
  return putCanonicalArtifact(generationDirectory, visibility, canonicalText(body));
}

export interface SealInput {
  parentManifestKey: string | null;
  createdAt: string;
  origin: DeliveryManifestOrigin;
  sources: DeliveryManifestSources;
  entries: DeliveryManifestEntry[];
}

export interface SealedGeneration {
  generationSequence: number;
  manifestKey: string;
  generationId: string;
  directory: string;
  manifest: DeliveryManifest;
}

/** Builds one generation in a staging directory; nothing is visible under `<root>/<seq>` until {@link seal}. */
export class GenerationBuilder {
  private sealed = false;
  private readonly put = new Map<string, DeliveryVisibility>();

  private constructor(
    readonly root: string,
    readonly generationSequence: number,
    readonly stagingDirectory: string,
  ) {}

  static async begin(root: string, generationSequence: number): Promise<GenerationBuilder> {
    const finalDir = generationDir(root, generationSequence);
    if (await exists(finalDir)) {
      throw new GenerationIntegrityError("GENERATION_EXISTS", `generation ${generationSequence} already exists`);
    }
    await mkdir(root, { recursive: true });
    const staging = path.join(root, `.staging-${generationDirName(generationSequence)}-${process.pid}-${randomBytes(4).toString("hex")}`);
    await mkdir(staging, { recursive: false });
    return new GenerationBuilder(root, generationSequence, staging);
  }

  private assertOpen(): void {
    if (this.sealed) throw new Error("generation builder already sealed or aborted");
  }

  async putArtifact(visibility: DeliveryVisibility, body: unknown): Promise<PutArtifactResult> {
    return this.putCanonical(visibility, canonicalText(body));
  }

  /** Copies verified canonical bytes (e.g. an artifact carried forward from the previous generation). */
  async putCanonical(visibility: DeliveryVisibility, text: string, expectedKey?: string): Promise<PutArtifactResult> {
    this.assertOpen();
    const result = await putCanonicalArtifact(this.stagingDirectory, visibility, text, expectedKey);
    const prior = this.put.get(result.artifactKey);
    if (prior && prior !== visibility) {
      throw new GenerationIntegrityError("VISIBILITY_VIOLATION", `artifact ${result.artifactKey} put as both public and secure`);
    }
    this.put.set(result.artifactKey, visibility);
    return result;
  }

  /**
   * Seals: sorts the entries, validates the manifest (content-delivery.v1 rules incl. visibility per kind), checks that
   * every referenced artifact was put with the entry's visibility and that nothing unreferenced was put, writes
   * `manifest.json` and renames the staging directory into place.
   *
   * Run under the single-writer lock (see the module doc). If the target sequence appears between the existence check
   * and the rename (a racing writer), the clash is reported as `GENERATION_EXISTS` — on Windows the rename fails with
   * EPERM / EEXIST / ENOTEMPTY, on POSIX with EEXIST / ENOTEMPTY (a non-empty sealed generation is never replaced).
   */
  async seal(input: SealInput): Promise<SealedGeneration> {
    this.assertOpen();
    const manifest: DeliveryManifest = {
      manifestVersion: DELIVERY_MANIFEST_VERSION,
      generationSequence: this.generationSequence,
      parentManifestKey: input.parentManifestKey,
      createdAt: input.createdAt,
      origin: input.origin,
      sources: input.sources,
      entries: [...input.entries].sort(compareEntries),
    };
    validateManifest(JSON.parse(JSON.stringify(manifest)));
    const referenced = new Set<string>();
    for (const entry of manifest.entries) {
      if (entry.artifactKey === null) continue;
      const visibility = this.put.get(entry.artifactKey);
      if (visibility === undefined) {
        throw new GenerationIntegrityError("ARTIFACT_MISSING", `(${entry.artifactKind}, ${entry.logicalKey}) names artifact ${entry.artifactKey}, which was not put`);
      }
      if (visibility !== entry.visibility) {
        throw new GenerationIntegrityError("VISIBILITY_VIOLATION", `(${entry.artifactKind}, ${entry.logicalKey}) is ${entry.visibility} but its artifact was put as ${visibility}`);
      }
      referenced.add(entry.artifactKey);
    }
    for (const key of this.put.keys()) {
      if (!referenced.has(key)) throw new GenerationIntegrityError("MANIFEST_INVALID", `artifact ${key} was put but no entry names it`);
    }
    const text = canonicalText(manifest);
    await writeDurably(path.join(this.stagingDirectory, MANIFEST_FILE_NAME), text, "wx");
    const finalDir = generationDir(this.root, this.generationSequence);
    if (await exists(finalDir)) {
      await this.abort();
      throw new GenerationIntegrityError("GENERATION_EXISTS", `generation ${this.generationSequence} already exists`);
    }
    // a just-written file may still be held briefly by an indexer / AV scanner on Windows → bounded retry; a target that
    // a racing writer created meanwhile is not retried and is reported as GENERATION_EXISTS
    try {
      await withSharingRetry(async () => {
        try {
          await rename(this.stagingDirectory, finalDir);
        } catch (err) {
          if (await exists(finalDir)) throw new GenerationIntegrityError("GENERATION_EXISTS", `generation ${this.generationSequence} already exists`);
          throw err;
        }
      }, 10_000);
    } catch (err) {
      await this.abort();
      throw err;
    }
    this.sealed = true;
    const manifestKey = manifestKeyOf(manifest);
    return {
      generationSequence: this.generationSequence,
      manifestKey,
      generationId: generationIdOf(this.generationSequence, manifestKey),
      directory: finalDir,
      manifest,
    };
  }

  /** Removes the staging directory (no-op once sealed). */
  async abort(): Promise<void> {
    if (this.sealed) return;
    this.sealed = true;
    await rm(this.stagingDirectory, { recursive: true, force: true });
  }
}

/** One artifact of a generation to write: an entry's fields plus its body (`null` only for a HELD entry without bytes). */
export interface GenerationEntryInput {
  artifactKind: DeliveryArtifactKind;
  logicalKey: string;
  body: unknown | null;
  sourceVersionId?: string | null;
  sourcePublishSequence?: number | null;
  sourceContentHash?: string | null;
  projectionVersion?: string | null;
  status?: DeliveryEntryStatus;
  heldReason?: string | null;
}

export interface WriteGenerationInput extends Omit<SealInput, "entries"> {
  generationSequence: number;
  entries: GenerationEntryInput[];
}

/** Writes and seals one whole generation (visibility fixed per kind). Aborts the staging directory on any failure. */
export async function writeGeneration(root: string, input: WriteGenerationInput): Promise<SealedGeneration> {
  const builder = await GenerationBuilder.begin(root, input.generationSequence);
  try {
    const entries: DeliveryManifestEntry[] = [];
    for (const e of input.entries) {
      const visibility = visibilityForKind(e.artifactKind);
      const artifactKey = e.body === null ? null : (await builder.putArtifact(visibility, e.body)).artifactKey;
      if (e.body !== null && artifactKey !== artifactKeyOf(e.body)) throw new Error("artifact key drift");
      entries.push({
        artifactKind: e.artifactKind,
        logicalKey: e.logicalKey,
        visibility,
        artifactKey,
        sourceVersionId: e.sourceVersionId ?? null,
        sourcePublishSequence: e.sourcePublishSequence ?? null,
        sourceContentHash: e.sourceContentHash ?? null,
        projectionVersion: e.projectionVersion ?? null,
        status: e.status ?? "READY",
        heldReason: e.heldReason ?? null,
      });
    }
    return await builder.seal({
      parentManifestKey: input.parentManifestKey,
      createdAt: input.createdAt,
      origin: input.origin,
      sources: input.sources,
      entries,
    });
  } catch (err) {
    await builder.abort();
    throw err;
  }
}

/** Bounded wait for a Windows sharing violation on the pointer rename (see swapPointer). */
export const POINTER_SWAP_RETRY_MS = 15_000;

/** Atomically replaces `<root>/CURRENT.json` with `pointer` (write-temp + rename). */
export async function swapPointer(root: string, pointer: DeliveryPointer): Promise<DeliveryPointer> {
  validatePointer(JSON.parse(JSON.stringify(pointer)));
  await mkdir(root, { recursive: true });
  const tmp = path.join(root, `.${POINTER_FILE_NAME}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`);
  try {
    await writeDurably(tmp, canonicalText(pointer), "wx");
    // Windows: a reader that has CURRENT.json open blocks the rename (EPERM/EBUSY). The single writer waits for a gap
    // instead of failing; 15 s covers a heavily loaded host (the W6 evidence run hit the old 5 s budget, WAVE6 §7 R3-1).
    await withSharingRetry(() => rename(tmp, pointerPath(root)), POINTER_SWAP_RETRY_MS);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
  return pointer;
}

export interface SwitchPointerOptions {
  reason: string;
  pinned?: boolean;
  switchedAt?: string;
}

/**
 * Points `<root>/CURRENT.json` at a sealed generation, recording the previously named manifest as
 * `previousManifestKey` (null when there was no pointer). The caller is responsible for having verified the target.
 */
export async function switchPointer(
  root: string,
  target: { generationSequence: number; manifestKey: string },
  options: SwitchPointerOptions,
): Promise<DeliveryPointer> {
  let previousManifestKey: string | null = null;
  try {
    previousManifestKey = (await readPointer(root)).manifestKey;
  } catch (err) {
    if (!(err instanceof GenerationIntegrityError && err.code === "POINTER_MISSING")) throw err;
  }
  return swapPointer(root, {
    pointerVersion: DELIVERY_POINTER_VERSION,
    generationSequence: target.generationSequence,
    manifestKey: target.manifestKey,
    previousManifestKey,
    pinned: options.pinned ?? false,
    switchedAt: options.switchedAt ?? new Date().toISOString(),
    reason: options.reason,
  });
}

/**
 * Removes leftover staging directories / temp pointer files of crashed writers (never touches a sealed generation).
 *
 * PRECONDITION: no writer is active on `root` — call it only at startup or while holding the single-writer lock (T4).
 * It deletes EVERY `.staging-*` directory and `.CURRENT.json.*.tmp` file, including those of a writer still running.
 */
export async function removeStaleStaging(root: string): Promise<string[]> {
  if (!(await exists(root))) return [];
  const removed: string[] = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.name.startsWith(".staging-") || (entry.name.startsWith(`.${POINTER_FILE_NAME}.`) && entry.name.endsWith(".tmp"))) {
      await rm(path.join(root, entry.name), { recursive: true, force: true });
      removed.push(entry.name);
    }
  }
  return removed;
}
