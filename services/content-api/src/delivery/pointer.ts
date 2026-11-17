/**
 * W6-A — the Class-B generation pointer `<root>/CURRENT.json` and the generation-root layout (WAVE6_EXECUTION_BRIEF §2 T1,
 * T8; §4 W6-A).
 *
 * Root layout (one root per content-api instance):
 *   <root>/CURRENT.json                       DeliveryPointer — which sealed generation is served (atomic rename swap)
 *   <root>/<generationSequence, 6 digits>/    one sealed generation
 *       manifest.json                         DeliveryManifest (RFC 8785 canonical bytes; manifestKey = sha256 of them)
 *       artifacts/<artifactKey>.json          public artifacts (canonical bytes; file name = sha256 of them)
 *       secure/<artifactKey>.json             server-only artifacts (secure_game_pool, learner_question; D-W6-13)
 *
 * `BAKED_GENERATIONS_DIR` is the ONE place the baked (git-tracked, image-copied) root is computed: W6-D's no-option path
 * in `createContentApp` and W6-E's `CONTENT_GENERATIONS_DIR` default import it; the Docker image never relies on the
 * emitted `dist/` depth (W6-D's Dockerfile sets `CONTENT_GENERATIONS_DIR` explicitly).
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { keParseStrictJson } from "@kpss/contracts";
import { isSha256Hex } from "./artifact-key.js";
import { GenerationIntegrityError, isUtcDateTime } from "./integrity.js";
import { DELIVERY_POINTER_VERSION, type DeliveryPointer } from "./model.js";

/** `services/content-api/generations/` when this module runs from `services/content-api/src/delivery/` (tsx / vitest). */
export const BAKED_GENERATIONS_DIR = fileURLToPath(new URL("../../generations/", import.meta.url));

export const POINTER_FILE_NAME = "CURRENT.json" as const;
export const MANIFEST_FILE_NAME = "manifest.json" as const;
export const PUBLIC_ARTIFACT_DIR = "artifacts" as const;
export const SECURE_ARTIFACT_DIR = "secure" as const;

/** The directory name of a generation: its sequence zero-padded to 6 digits. */
export function generationDirName(generationSequence: number): string {
  if (!Number.isSafeInteger(generationSequence) || generationSequence < 0 || generationSequence > 999_999) {
    throw new RangeError(`generationSequence out of range: ${generationSequence}`);
  }
  return String(generationSequence).padStart(6, "0");
}

export function generationDir(root: string, generationSequence: number): string {
  return path.join(root, generationDirName(generationSequence));
}

export function pointerPath(root: string): string {
  return path.join(root, POINTER_FILE_NAME);
}

const POINTER_KEYS = ["pointerVersion", "generationSequence", "manifestKey", "previousManifestKey", "pinned", "switchedAt", "reason"];

/** Validates a parsed pointer against content-delivery.v1 `DeliveryPointer` (closed; every field required). */
export function validatePointer(value: unknown): DeliveryPointer {
  const bad = (why: string): never => {
    throw new GenerationIntegrityError("POINTER_INVALID", `${POINTER_FILE_NAME}: ${why}`);
  };
  if (typeof value !== "object" || value === null || Array.isArray(value)) bad("not an object");
  const p = value as Record<string, unknown>;
  for (const k of Object.keys(p)) if (!POINTER_KEYS.includes(k)) bad(`unknown member '${k}'`);
  for (const k of POINTER_KEYS) if (!(k in p)) bad(`missing member '${k}'`);
  if (p.pointerVersion !== DELIVERY_POINTER_VERSION) bad("pointerVersion");
  if (!Number.isSafeInteger(p.generationSequence) || (p.generationSequence as number) < 0) bad("generationSequence");
  if (!isSha256Hex(p.manifestKey)) bad("manifestKey");
  if (!(p.previousManifestKey === null || isSha256Hex(p.previousManifestKey))) bad("previousManifestKey");
  if (typeof p.pinned !== "boolean") bad("pinned");
  if (!isUtcDateTime(p.switchedAt)) bad("switchedAt");
  if (typeof p.reason !== "string" || p.reason.length < 1 || p.reason.length > 500) bad("reason");
  return p as unknown as DeliveryPointer;
}

/**
 * Parses pointer text STRICTLY (duplicate members, a leading BOM or any non-JSON byte → `POINTER_INVALID`), like every
 * other store file. The writer stores it canonical; canonical form itself is not required of the pointer.
 */
export function parsePointer(text: string): DeliveryPointer {
  let value: unknown;
  try {
    value = keParseStrictJson(text);
  } catch {
    throw new GenerationIntegrityError("POINTER_INVALID", `${POINTER_FILE_NAME} is not strict JSON`);
  }
  return validatePointer(value);
}

/**
 * Codes treated as a TRANSIENT sharing violation. On Windows a file held open by another process (a poller, an indexer,
 * an AV scanner) surfaces as `EPERM` / `EACCES` / `EBUSY`; on POSIX `EPERM` / `EACCES` are real permission errors and
 * are rethrown at once — only `EBUSY` is retried there.
 */
const SHARING_VIOLATION_CODES: ReadonlySet<string> =
  process.platform === "win32" ? new Set(["EPERM", "EACCES", "EBUSY"]) : new Set(["EBUSY"]);

/**
 * Retries a file operation that failed with a TRANSIENT sharing violation (see {@link SHARING_VIOLATION_CODES}: e.g. a
 * rename over `CURRENT.json` while a poller holds it open for a few milliseconds, or a read during that rename). Bounded
 * (`totalMs`, default ~2 s); any other error, or a violation that persists past the bound, is rethrown.
 */
export async function withSharingRetry<T>(op: () => Promise<T>, totalMs = 2_000): Promise<T> {
  const deadline = Date.now() + totalMs;
  let delay = 5;
  for (;;) {
    try {
      return await op();
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (!code || !SHARING_VIOLATION_CODES.has(code) || Date.now() >= deadline) throw err;
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay = Math.min(delay * 2, 100);
    }
  }
}

/** Reads and validates `<root>/CURRENT.json`. A missing root or pointer is `POINTER_MISSING` (fail closed). */
export async function readPointer(root: string): Promise<DeliveryPointer> {
  let text: string;
  try {
    text = await withSharingRetry(() => readFile(pointerPath(root), "utf8"));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new GenerationIntegrityError("POINTER_MISSING", `no ${POINTER_FILE_NAME} under the generations root`);
    }
    throw err;
  }
  return parsePointer(text);
}
