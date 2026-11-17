/**
 * W6-E — operator CLI for the content generation store (WAVE6_EXECUTION_BRIEF §2 T8, §4 W6-E; roadmap §M16 Rollback).
 *
 *   npx tsx services/content-api/src/delivery-generation-cli.ts <command>
 *
 *   status                 the pointer and whether the generation it names verifies
 *   list                   every generation directory under the root: sealed? verifies? current?
 *   rollback [--to <seq>]  repoint `CURRENT.json` to the PREVIOUS generation (the one whose manifest hashes to the
 *                          pointer's `previousManifestKey`) or to `<seq>`, after re-verifying every artifact of the
 *                          target, and set `pinned: true` (the materializer refuses to seal while pinned, exit 4, T8)
 *   pin                    set `pinned: true` without switching
 *   unpin                  clear `pinned`
 *
 * The root is `config.ts` `contentGenerationsDir` (`CONTENT_GENERATIONS_DIR`). Output: one JSON line on stdout; refusals
 * and failures name codes / sequences only, never artifact content.
 *
 * Exit codes: 0 ok · 2 refused · 3 integrity failure · 4 pinned.
 *   2 — bad usage; missing root; a write against the baked (git-tracked) root; the single-writer lock is held; rollback
 *       target missing or unsealed, no previous generation recorded, target equal to the current one (no-op) or not
 *       older than it; `unpin` on a pointer that is not pinned (no-op);
 *   3 — the pointer is missing or invalid, the current generation (status) or the rollback target fails verification;
 *   4 — `pin` on an already pinned pointer; plain `rollback` on a pinned pointer (its previous generation is the one an
 *       earlier rollback left; go further back with `--to <seq>`, or `unpin` first).
 *
 * Writes (rollback, pin, unpin) hold the single-writer lockfile `<root>/.materializer.lock` (T4 `O_EXCL`, shared with
 * W6-M's materializer, §7 R1-7) for the whole check → switch. Nothing is ever deleted (GC deferred, T8).
 */

import { open, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { generationIdOf, sha256HexOfBytes } from "./delivery/artifact-key.js";
import { listGenerationSequences, loadGeneration } from "./delivery/file-generation-store.js";
import type { GenerationStoreView } from "./delivery/generation-store.js";
import { swapPointer, switchPointer } from "./delivery/generation-writer.js";
import { GenerationIntegrityError } from "./delivery/integrity.js";
import type { DeliveryPointer } from "./delivery/model.js";
import { BAKED_GENERATIONS_DIR, MANIFEST_FILE_NAME, generationDir, readPointer } from "./delivery/pointer.js";

export const CLI_EXIT = Object.freeze({ OK: 0, REFUSED: 2, INTEGRITY: 3, PINNED: 4 });
export type CliExitCode = (typeof CLI_EXIT)[keyof typeof CLI_EXIT];

/** The T4 single-writer lockfile, shared with the materializer (O_EXCL create, removed on release). */
export const SINGLE_WRITER_LOCK_FILE = ".materializer.lock" as const;

export const CLI_USAGE =
  "usage: delivery-generation-cli <status | list | rollback [--to <seq>] | pin | unpin>  (root: the configured content generations directory)";

export interface CliIo {
  out(line: string): void;
  err(line: string): void;
}

const PROCESS_IO: CliIo = {
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
};

class CliStop extends Error {
  constructor(
    readonly exitCode: CliExitCode,
    message: string,
    readonly code: string | null = null,
  ) {
    super(message);
  }
}

const refuse = (message: string, code: string | null = null) => new CliStop(CLI_EXIT.REFUSED, message, code);

/** Maps a load/verify failure: a missing or unsealed generation is a refusal (2), every other defect integrity (3). */
function loadFailure(err: unknown, what: string): CliStop {
  if (err instanceof CliStop) return err;
  if (err instanceof GenerationIntegrityError) {
    if (err.code === "GENERATION_MISSING") return refuse(`${what} is missing or unsealed`, err.code);
    return new CliStop(CLI_EXIT.INTEGRITY, `${what} failed verification`, err.code);
  }
  return new CliStop(CLI_EXIT.INTEGRITY, `${what} could not be verified (${(err as Error).message})`, "READ_ERROR");
}

function pointerFailure(err: unknown): CliStop {
  if (err instanceof GenerationIntegrityError) return new CliStop(CLI_EXIT.INTEGRITY, "the generation pointer is missing or invalid", err.code);
  return new CliStop(CLI_EXIT.INTEGRITY, `the generation pointer could not be read (${(err as Error).message})`, "READ_ERROR");
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string) => {
    let resolved = path.resolve(p);
    try {
      resolved = realpathSync(resolved);
    } catch {
      // a root that does not exist yet compares by its resolved path
    }
    resolved = resolved.replace(/[\\/]+$/, "");
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return norm(a) === norm(b);
}

async function requireRootDirectory(root: string): Promise<void> {
  try {
    if ((await stat(root)).isDirectory()) return;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  throw refuse("the generations root does not exist or is not a directory", "ROOT_MISSING");
}

async function acquireLock(root: string): Promise<() => Promise<void>> {
  const file = path.join(root, SINGLE_WRITER_LOCK_FILE);
  let handle;
  try {
    handle = await open(file, "wx");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") {
      throw refuse(`the single-writer lock ${SINGLE_WRITER_LOCK_FILE} is held (another writer is running, or a crashed one left it)`, "LOCK_HELD");
    }
    throw err;
  }
  try {
    await handle.writeFile(JSON.stringify({ holder: "delivery-generation-cli", pid: process.pid, acquiredAt: new Date().toISOString() }));
  } finally {
    await handle.close();
  }
  return async () => {
    await rm(file, { force: true });
  };
}

async function withWriteLock<T>(root: string, body: () => Promise<T>): Promise<T> {
  if (samePath(root, BAKED_GENERATIONS_DIR)) {
    throw refuse("refusing to write the baked generations root; configure a writable content generations directory", "BAKED_ROOT");
  }
  await requireRootDirectory(root);
  const release = await acquireLock(root);
  try {
    return await body();
  } finally {
    await release();
  }
}

async function readPointerOrStop(root: string): Promise<DeliveryPointer> {
  try {
    return await readPointer(root);
  } catch (err) {
    throw pointerFailure(err);
  }
}

/** sha256 of a generation's raw `manifest.json` bytes (= its manifestKey), or null when there is none. */
async function manifestKeyOnDisk(root: string, generationSequence: number): Promise<string | null> {
  try {
    return sha256HexOfBytes(await readFile(path.join(generationDir(root, generationSequence), MANIFEST_FILE_NAME)));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

function pointerSummary(pointer: DeliveryPointer) {
  return {
    generationSequence: pointer.generationSequence,
    generationId: generationIdOf(pointer.generationSequence, pointer.manifestKey),
    manifestKey: pointer.manifestKey,
    previousManifestKey: pointer.previousManifestKey,
    pinned: pointer.pinned,
    switchedAt: pointer.switchedAt,
    reason: pointer.reason,
  };
}

async function cmdStatus(root: string, io: CliIo): Promise<CliExitCode> {
  await requireRootDirectory(root);
  const pointer = await readPointerOrStop(root);
  try {
    await loadGeneration(root, pointer.generationSequence, pointer.manifestKey);
  } catch (err) {
    const stop = loadFailure(err, `generation ${pointer.generationSequence} named by the pointer`);
    // a pointer naming a generation that is not on disk is an integrity failure of the served state, not a refusal
    throw new CliStop(CLI_EXIT.INTEGRITY, stop.message, stop.code);
  }
  io.out(JSON.stringify({ command: "status", ok: true, pointer: pointerSummary(pointer), verified: true }));
  return CLI_EXIT.OK;
}

async function cmdList(root: string, io: CliIo): Promise<CliExitCode> {
  await requireRootDirectory(root);
  let pointer: DeliveryPointer | null = null;
  let pointerCode: string | null = null;
  try {
    pointer = await readPointer(root);
  } catch (err) {
    pointerCode = err instanceof GenerationIntegrityError ? err.code : "READ_ERROR";
  }
  const generations = [];
  for (const seq of await listGenerationSequences(root)) {
    const isCurrent = pointer !== null && pointer.generationSequence === seq;
    try {
      const view = await loadGeneration(root, seq);
      generations.push({
        generationSequence: seq,
        generationId: view.generationId,
        manifestKey: view.manifestKey,
        origin: view.manifest.origin,
        entries: view.manifest.entries.length,
        sealed: true,
        verified: true,
        current: isCurrent && pointer!.manifestKey === view.manifestKey,
        code: null,
      });
    } catch (err) {
      const code = err instanceof GenerationIntegrityError ? err.code : "READ_ERROR";
      generations.push({
        generationSequence: seq,
        generationId: null,
        manifestKey: await manifestKeyOnDisk(root, seq).catch(() => null),
        origin: null,
        entries: null,
        sealed: code !== "GENERATION_MISSING",
        verified: false,
        current: isCurrent,
        code,
      });
    }
  }
  io.out(JSON.stringify({ command: "list", ok: true, pointer: pointer ? pointerSummary(pointer) : null, pointerCode, generations }));
  return CLI_EXIT.OK;
}

async function cmdRollback(root: string, to: number | null, io: CliIo): Promise<CliExitCode> {
  return withWriteLock(root, async () => {
    const pointer = await readPointerOrStop(root);
    if (to === null && pointer.pinned) {
      throw new CliStop(
        CLI_EXIT.PINNED,
        "the pointer is pinned by an earlier rollback; its previous generation is the one rolled back from — use --to <seq> or unpin first",
        "POINTER_PINNED",
      );
    }
    let targetSeq: number;
    let expectedKey: string | null;
    if (to !== null) {
      targetSeq = to;
      expectedKey = null;
    } else {
      if (pointer.previousManifestKey === null) throw refuse("the pointer records no previous generation", "NO_PREVIOUS");
      if (pointer.previousManifestKey === pointer.manifestKey) throw refuse("the previous generation is the current one (no-op)", "NO_OP");
      let found: number | null = null;
      for (const seq of await listGenerationSequences(root)) {
        if ((await manifestKeyOnDisk(root, seq)) === pointer.previousManifestKey) {
          found = seq;
          break;
        }
      }
      if (found === null) throw refuse("the previous generation is not on disk", "GENERATION_MISSING");
      targetSeq = found;
      expectedKey = pointer.previousManifestKey;
    }
    if (targetSeq === pointer.generationSequence) throw refuse(`generation ${targetSeq} is already current (no-op)`, "NO_OP");
    if (targetSeq > pointer.generationSequence) {
      throw refuse(`generation ${targetSeq} is not older than the current generation ${pointer.generationSequence}`, "NOT_OLDER");
    }
    let target: GenerationStoreView;
    try {
      // full re-verification of the target: manifest canonical + key, every artifact re-hashed, no orphan
      target = await loadGeneration(root, targetSeq, expectedKey);
    } catch (err) {
      throw loadFailure(err, `rollback target generation ${targetSeq}`);
    }
    const from = generationIdOf(pointer.generationSequence, pointer.manifestKey);
    const next = await switchPointer(
      root,
      { generationSequence: target.generationSequence, manifestKey: target.manifestKey },
      { reason: `rollback: ${from} -> ${target.generationId} (operator, delivery-generation-cli)`, pinned: true },
    );
    io.out(JSON.stringify({ command: "rollback", ok: true, from, to: target.generationId, pointer: pointerSummary(next) }));
    return CLI_EXIT.OK;
  });
}

async function cmdPin(root: string, pinned: boolean, io: CliIo): Promise<CliExitCode> {
  return withWriteLock(root, async () => {
    const pointer = await readPointerOrStop(root);
    if (pinned && pointer.pinned) throw new CliStop(CLI_EXIT.PINNED, "the pointer is already pinned", "POINTER_PINNED");
    if (!pinned && !pointer.pinned) throw refuse("the pointer is not pinned (no-op)", "NO_OP");
    // only the hold changes: same generation, same previous generation, same switch time and reason
    const next = await swapPointer(root, { ...pointer, pinned });
    io.out(JSON.stringify({ command: pinned ? "pin" : "unpin", ok: true, pointer: pointerSummary(next) }));
    return CLI_EXIT.OK;
  });
}

interface ParsedArgs {
  command: "status" | "list" | "rollback" | "pin" | "unpin";
  to: number | null;
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  const [command, ...rest] = argv;
  if (command !== "status" && command !== "list" && command !== "rollback" && command !== "pin" && command !== "unpin") {
    throw refuse(CLI_USAGE, "USAGE");
  }
  let to: number | null = null;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    let value: string | undefined;
    if (command === "rollback" && arg === "--to") value = rest[++i];
    else if (command === "rollback" && arg.startsWith("--to=")) value = arg.slice("--to=".length);
    else throw refuse(`unexpected argument '${arg}'. ${CLI_USAGE}`, "USAGE");
    if (to !== null || value === undefined || !/^[0-9]{1,6}$/.test(value)) {
      throw refuse(`--to needs one generation sequence (0..999999). ${CLI_USAGE}`, "USAGE");
    }
    to = Number(value);
  }
  return { command, to };
}

/** Runs one CLI command; returns the exit code (never throws). */
export async function runDeliveryGenerationCli(argv: readonly string[], io: CliIo = PROCESS_IO): Promise<CliExitCode> {
  try {
    const args = parseArgs(argv);
    let root: string;
    try {
      root = loadConfig().contentGenerationsDir;
    } catch (err) {
      throw refuse(`configuration refused: ${(err as Error).message}`, "CONFIG");
    }
    switch (args.command) {
      case "status":
        return await cmdStatus(root, io);
      case "list":
        return await cmdList(root, io);
      case "rollback":
        return await cmdRollback(root, args.to, io);
      case "pin":
        return await cmdPin(root, true, io);
      case "unpin":
        return await cmdPin(root, false, io);
    }
  } catch (err) {
    const stop = err instanceof CliStop ? err : new CliStop(CLI_EXIT.INTEGRITY, `unexpected failure: ${(err as Error).message}`, "UNEXPECTED");
    io.err(JSON.stringify({ ok: false, exitCode: stop.exitCode, code: stop.code, message: stop.message }));
    return stop.exitCode;
  }
}

function isEntryModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return samePath(realpathSync(entry), fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryModule()) {
  void runDeliveryGenerationCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
