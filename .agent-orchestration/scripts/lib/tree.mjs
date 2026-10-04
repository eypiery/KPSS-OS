// Working-tree snapshots inside a slot: used to (a) prove a read-only role changed nothing and
// (b) undo any out-of-scope edit a role made. Content-addressed, only touches the slot.
import fs from "node:fs";
import path from "node:path";
import { git } from "./proc.mjs";
import { changedFiles } from "./worktrees.mjs";

/** Capture the exact content of every file that differs from `baseSha` (null = deleted). */
export function captureTree(slot, baseSha) {
  const files = new Map();
  for (const f of changedFiles(slot, baseSha)) {
    for (const p of [f.path, ...(f.oldPath ? [f.oldPath] : [])]) {
      const abs = path.join(slot, p);
      files.set(p, fs.existsSync(abs) && fs.statSync(abs).isFile() ? fs.readFileSync(abs) : null);
    }
  }
  return files;
}

/** Paths whose content now differs from the snapshot (added, modified or deleted since). */
export function diffAgainstSnapshot(slot, baseSha, snap) {
  const now = captureTree(slot, baseSha);
  const changed = [];
  for (const [p, buf] of now) {
    const before = snap.get(p);
    if (before === undefined || !sameContent(before, buf)) changed.push(p);
  }
  for (const [p, before] of snap) if (!now.has(p) && before !== null) changed.push(p); // reverted to base by the role
  return [...new Set(changed)];
}

function sameContent(a, b) {
  if (a === null || b === null) return a === b;
  return a.equals(b);
}

/** Put the listed paths back to their snapshot state (or to base if the snapshot did not have them). */
export function restorePaths(slot, baseSha, snap, paths) {
  for (const p of paths) {
    const abs = path.join(slot, p);
    if (snap.has(p)) {
      const buf = snap.get(p);
      if (buf === null) fs.rmSync(abs, { force: true });
      else {
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, buf);
      }
      continue;
    }
    const inBase = git(slot, ["cat-file", "-e", `${baseSha}:${p}`], { allowFail: true }).code === 0;
    if (inBase) git(slot, ["checkout", baseSha, "--", p], { allowFail: true });
    else fs.rmSync(abs, { force: true, recursive: true });
  }
}
