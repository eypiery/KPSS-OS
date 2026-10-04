// Working-tree snapshots inside a slot: used to (a) prove a read-only role changed nothing and
// (b) undo any out-of-scope edit a role made. Content-addressed, only touches the slot (host dir or
// sandbox-container path — see slotfs.mjs).
import { git } from "./proc.mjs";
import { changedFiles } from "./worktrees.mjs";
import { slotRead, slotWrite, slotRemove } from "./slotfs.mjs";

/** Capture the exact content of every file that differs from `baseSha` (null = deleted). */
export function captureTree(slot, baseSha) {
  const files = new Map();
  for (const f of changedFiles(slot, baseSha)) {
    for (const p of [f.path, ...(f.oldPath ? [f.oldPath] : [])]) files.set(p, slotRead(slot, p));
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
    if (snap.has(p)) {
      const buf = snap.get(p);
      if (buf === null) slotRemove(slot, p);
      else slotWrite(slot, p, buf);
      continue;
    }
    const inBase = git(slot, ["cat-file", "-e", `${baseSha}:${p}`], { allowFail: true }).code === 0;
    if (inBase) git(slot, ["checkout", baseSha, "--", p], { allowFail: true });
    else slotRemove(slot, p);
  }
}
