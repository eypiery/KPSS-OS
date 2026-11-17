/**
 * W6-M — the single-writer lock of a generations root (WAVE6_EXECUTION_BRIEF §2 T4; §7 R1-7): an exclusive lockfile
 * `<root>/.materializer.lock` created with `O_EXCL` (`wx`). Held around begin → seal → switchPointer and around
 * `removeStaleStaging` (A's library does not take it itself). A held lock is never stolen: a crashed runner leaves the
 * file behind and an operator removes it after checking no writer is running (the file records pid and start time).
 */

import { open, rm } from "node:fs/promises";
import path from "node:path";

export const GENERATIONS_LOCK_FILE_NAME = ".materializer.lock" as const;

export class GenerationsLockHeldError extends Error {
  constructor(readonly lockPath: string) {
    super(`the generations root is locked by another writer (${GENERATIONS_LOCK_FILE_NAME} exists)`);
    this.name = "GenerationsLockHeldError";
  }
}

export interface GenerationsLock {
  readonly path: string;
  release(): Promise<void>;
}

/** Takes the exclusive lock or throws {@link GenerationsLockHeldError}. The root directory must exist. */
export async function acquireGenerationsLock(root: string, holder = "materializer"): Promise<GenerationsLock> {
  const lockPath = path.join(root, GENERATIONS_LOCK_FILE_NAME);
  let handle;
  try {
    handle = await open(lockPath, "wx");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") throw new GenerationsLockHeldError(lockPath);
    throw err;
  }
  try {
    await handle.writeFile(`${JSON.stringify({ holder, pid: process.pid, startedAt: new Date().toISOString() })}\n`, "utf8");
  } finally {
    await handle.close();
  }
  let released = false;
  return {
    path: lockPath,
    async release() {
      if (released) return;
      released = true;
      await rm(lockPath, { force: true });
    },
  };
}
