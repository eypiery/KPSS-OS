/**
 * W6-A — load ONE generation from the file store and verify every byte before it can be served (WAVE6_EXECUTION_BRIEF
 * §4 W6-A, T1/T2/T5). Fail closed: any defect throws {@link GenerationIntegrityError}; a partially valid generation is
 * never returned.
 *
 * Checks, in order: the generation directory exists; `manifest.json` is canonical and (when the pointer is given) hashes
 * to the pointer's `manifestKey`; the manifest passes the content-delivery.v1 rules (closed, sorted, unique, visibility
 * per kind, READY/HELD consistency) and names this generation's sequence; every referenced artifact exists in the folder
 * its visibility selects (`artifacts/` public, `secure/` server-only), hashes to its file name and is canonical; no
 * orphan file sits in either folder; a topic artifact's `slug` equals its entry's `logicalKey`.
 *
 * Every hash is taken over the RAW file bytes (never a decoded text), and the text a view holds is exactly those bytes:
 * a BOM or any other extra byte fails the load (store invariant fileName = sha256(fileBytes)).
 */

import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { generationIdOf, isSha256Hex } from "./artifact-key.js";
import type { GenerationStoreView, ResolvedArtifact, StoredArtifact } from "./generation-store.js";
import { GenerationIntegrityError, validateManifest, verifyArtifactBytes, verifyCanonicalBytes } from "./integrity.js";
import type { DeliveryArtifactKind, DeliveryManifest, DeliveryPointer, DeliveryVisibility } from "./model.js";
import {
  MANIFEST_FILE_NAME,
  PUBLIC_ARTIFACT_DIR,
  SECURE_ARTIFACT_DIR,
  generationDir,
  readPointer,
} from "./pointer.js";

const ARTIFACT_FILE = /^([0-9a-f]{64})\.json$/;
const GENERATION_DIR = /^\d{6}$/;

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

async function isDirectory(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isDirectory();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw err;
  }
}

async function listArtifactFiles(dir: string, folder: string): Promise<Set<string>> {
  const keys = new Set<string>();
  if (!(await isDirectory(dir))) return keys;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const match = entry.isFile() ? ARTIFACT_FILE.exec(entry.name) : null;
    if (!match) throw new GenerationIntegrityError("MANIFEST_INVALID", `unexpected entry '${folder}/${entry.name}' in the generation`);
    keys.add(match[1]!);
  }
  return keys;
}

class LoadedGeneration implements GenerationStoreView {
  readonly generationId: string;
  readonly generationSequence: number;
  private readonly readyByKindKey: Map<string, ResolvedArtifact>;
  /** Artifacts named by at least one READY entry — the only ones {@link getArtifact} returns (HELD bytes never serve, T5). */
  private readonly servable: Map<string, StoredArtifact>;

  constructor(
    readonly manifestKey: string,
    readonly manifest: Readonly<DeliveryManifest>,
    artifacts: ReadonlyMap<string, StoredArtifact>,
  ) {
    this.generationSequence = manifest.generationSequence;
    this.generationId = generationIdOf(manifest.generationSequence, manifestKey);
    this.readyByKindKey = new Map();
    this.servable = new Map();
    for (const entry of manifest.entries) {
      if (entry.status !== "READY" || entry.artifactKey === null) continue;
      const artifact = artifacts.get(entry.artifactKey);
      if (!artifact) continue;
      this.readyByKindKey.set(`${entry.artifactKind}\u0000${entry.logicalKey}`, { entry, artifact });
      this.servable.set(entry.artifactKey, artifact);
    }
  }

  getArtifact(artifactKey: string): StoredArtifact | null {
    return (isSha256Hex(artifactKey) && this.servable.get(artifactKey)) || null;
  }

  resolve(kind: DeliveryArtifactKind, logicalKey: string): ResolvedArtifact | null {
    return this.readyByKindKey.get(`${kind}\u0000${logicalKey}`) ?? null;
  }
}

/**
 * Loads and fully verifies generation `generationSequence` under `root`. With `expectedManifestKey` (from the pointer)
 * the manifest must hash to it (`MANIFEST_KEY_MISMATCH` otherwise).
 */
export async function loadGeneration(
  root: string,
  generationSequence: number,
  expectedManifestKey: string | null = null,
): Promise<GenerationStoreView> {
  const dir = generationDir(root, generationSequence);
  if (!(await isDirectory(dir))) {
    throw new GenerationIntegrityError("GENERATION_MISSING", `generation ${generationSequence} is not on disk`);
  }
  let manifestBytes: Buffer;
  try {
    manifestBytes = await readFile(path.join(dir, MANIFEST_FILE_NAME));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new GenerationIntegrityError("GENERATION_MISSING", `generation ${generationSequence} has no ${MANIFEST_FILE_NAME} (unsealed)`);
    }
    throw err;
  }
  const verifiedManifest = verifyCanonicalBytes(
    manifestBytes,
    `generation ${generationSequence} manifest`,
    expectedManifestKey,
    "MANIFEST_KEY_MISMATCH",
  );
  const manifest = validateManifest(verifiedManifest.value);
  if (manifest.generationSequence !== generationSequence) {
    throw new GenerationIntegrityError("MANIFEST_INVALID", `manifest names generation ${manifest.generationSequence}, directory is ${generationSequence}`);
  }
  // the key of the SAME raw bytes that were verified (and, with a pointer, matched its manifestKey)
  const manifestKey = verifiedManifest.sha256;

  const onDisk: Record<DeliveryVisibility, Set<string>> = {
    public: await listArtifactFiles(path.join(dir, PUBLIC_ARTIFACT_DIR), PUBLIC_ARTIFACT_DIR),
    secure: await listArtifactFiles(path.join(dir, SECURE_ARTIFACT_DIR), SECURE_ARTIFACT_DIR),
  };
  const referenced: Record<DeliveryVisibility, Set<string>> = { public: new Set(), secure: new Set() };
  const artifacts = new Map<string, StoredArtifact>();
  for (const entry of manifest.entries) {
    const key = entry.artifactKey;
    if (key === null) continue;
    const other: DeliveryVisibility = entry.visibility === "public" ? "secure" : "public";
    if (referenced[other].has(key) || (!onDisk[entry.visibility].has(key) && onDisk[other].has(key))) {
      throw new GenerationIntegrityError(
        "VISIBILITY_VIOLATION",
        `${entry.visibility} entry (${entry.artifactKind}, ${entry.logicalKey}) references an artifact stored as ${other}`,
      );
    }
    if (!onDisk[entry.visibility].has(key)) {
      throw new GenerationIntegrityError("ARTIFACT_MISSING", `artifact ${key} of (${entry.artifactKind}, ${entry.logicalKey}) is missing`);
    }
    referenced[entry.visibility].add(key);
    if (artifacts.has(key)) continue;
    const folder = entry.visibility === "public" ? PUBLIC_ARTIFACT_DIR : SECURE_ARTIFACT_DIR;
    const bytes = await readFile(path.join(dir, folder, `${key}.json`));
    const verified = verifyArtifactBytes(key, bytes, `${folder}/${key}.json`);
    artifacts.set(key, Object.freeze({ artifactKey: key, visibility: entry.visibility, canonicalText: verified.text, body: deepFreeze(verified.value) }));
  }
  for (const entry of manifest.entries) {
    if (entry.artifactKind !== "topic" || entry.artifactKey === null) continue;
    const body = artifacts.get(entry.artifactKey)?.body as { slug?: unknown } | undefined;
    if (!body || typeof body !== "object" || body.slug !== entry.logicalKey) {
      throw new GenerationIntegrityError("MANIFEST_INVALID", `topic entry '${entry.logicalKey}' does not match its artifact's slug`);
    }
  }
  for (const visibility of ["public", "secure"] as const) {
    for (const key of onDisk[visibility]) {
      if (!referenced[visibility].has(key)) {
        throw new GenerationIntegrityError("MANIFEST_INVALID", `orphan ${visibility} artifact ${key} is not named by the manifest`);
      }
    }
  }
  return new LoadedGeneration(manifestKey, deepFreeze(manifest), artifacts);
}

/** Reads `<root>/CURRENT.json` and loads + verifies the generation it names (manifest must hash to the pointer's key). */
export async function loadCurrentGeneration(root: string): Promise<{ pointer: DeliveryPointer; view: GenerationStoreView }> {
  const pointer = await readPointer(root);
  const view = await loadGeneration(root, pointer.generationSequence, pointer.manifestKey);
  return { pointer, view };
}

/** The sequences of every generation directory under `root` (sealed or not), ascending. */
export async function listGenerationSequences(root: string): Promise<number[]> {
  if (!(await isDirectory(root))) return [];
  const out: number[] = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isDirectory() && GENERATION_DIR.test(entry.name)) out.push(Number(entry.name));
  }
  return out.sort((a, b) => a - b);
}
