// Durable JSON state with atomic writes and lease-based locks.
//
// - Every write goes to a temp file in the same directory and is renamed over the target
//   (atomic on NTFS for same-volume rename), so a crash never leaves a half-written file.
// - Locks are directories/files created with exclusive-create semantics. A lock carries an
//   owner + expiry (lease); a holder must renew it. Expired leases can be stolen, which is how
//   a crashed process's task becomes available again — and `attemptCount` is NOT reset by that.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function readJson(file, fallback = undefined) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT" && fallback !== undefined) return fallback;
    if (fallback !== undefined && e instanceof SyntaxError) return fallback;
    throw e;
  }
}

export function writeJsonAtomic(file, value) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n", "utf8");
  // rename can fail transiently on Windows when an AV scanner holds the target; retry briefly.
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (e) {
      if (i >= 8 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) {
        try {
          fs.rmSync(tmp, { force: true });
        } catch {
          /* ignore */
        }
        throw e;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * (i + 1));
    }
  }
}

export function appendJsonl(file, record) {
  ensureDir(path.dirname(file));
  fs.appendFileSync(file, JSON.stringify(record) + "\n", "utf8");
}

export const nowIso = () => new Date().toISOString();

/* ------------------------------------------------------------------ leases ------------ */

export class LeaseLock {
  /** @param {string} file lock file path; @param {string} owner identifies the holder */
  constructor(file, owner) {
    this.file = file;
    this.owner = owner;
  }

  read() {
    return readJson(this.file, null);
  }

  /** Try to take the lock. Returns true if we hold it afterwards. */
  acquire(ttlMs, meta = {}) {
    ensureDir(path.dirname(this.file));
    const record = { owner: this.owner, pid: process.pid, acquiredAt: nowIso(), expiresAt: new Date(Date.now() + ttlMs).toISOString(), ...meta };
    try {
      fs.writeFileSync(this.file, JSON.stringify(record, null, 2), { flag: "wx" }); // exclusive create
      return true;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    const cur = this.read();
    const expired = !cur || Date.parse(cur.expiresAt) < Date.now();
    if (cur && cur.owner === this.owner) {
      this.renew(ttlMs);
      return true;
    }
    if (!expired) return false;
    // Steal an expired lease: delete-then-exclusive-create so two stealers cannot both win.
    try {
      fs.rmSync(this.file, { force: true });
      fs.writeFileSync(this.file, JSON.stringify(record, null, 2), { flag: "wx" });
      return true;
    } catch (e) {
      if (e.code === "EEXIST" || e.code === "EPERM" || e.code === "EBUSY") return false;
      throw e;
    }
  }

  renew(ttlMs) {
    const cur = this.read();
    if (!cur || cur.owner !== this.owner) return false;
    cur.expiresAt = new Date(Date.now() + ttlMs).toISOString();
    writeJsonAtomic(this.file, cur);
    return true;
  }

  heldByMe() {
    const cur = this.read();
    return !!cur && cur.owner === this.owner && Date.parse(cur.expiresAt) >= Date.now();
  }

  release() {
    const cur = this.read();
    if (cur && cur.owner === this.owner) fs.rmSync(this.file, { force: true });
  }
}
