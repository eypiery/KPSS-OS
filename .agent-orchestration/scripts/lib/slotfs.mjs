// File access inside a slot, regardless of where the slot lives (host directory or sandbox-container path).
// Container paths are POSIX and are only ever touched through `docker exec` — never through the host filesystem.
import fs from "node:fs";
import path from "node:path";
import { isRemotePath, remoteSync } from "./proc.mjs";

export function slotJoin(slot, rel) {
  return isRemotePath(slot) ? path.posix.join(slot, rel.split("\\").join("/")) : path.join(slot, rel);
}

export function slotRead(slot, rel) {
  if (!isRemotePath(slot)) {
    const abs = path.join(slot, rel);
    return fs.existsSync(abs) && fs.statSync(abs).isFile() ? fs.readFileSync(abs) : null;
  }
  const abs = slotJoin(slot, rel);
  if (remoteSync(slot, ["test", "-f", abs]).status !== 0) return null;
  const r = remoteSync(slot, ["cat", "--", abs], { binary: true });
  return r.status === 0 ? r.stdout : null;
}

export function slotWrite(slot, rel, buf) {
  if (!isRemotePath(slot)) {
    const abs = path.join(slot, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, buf);
    return;
  }
  const abs = slotJoin(slot, rel);
  const r = remoteSync(slot, ["sh", "-c", 'mkdir -p "$(dirname "$1")" && cat > "$1"', "sh", abs], { input: buf, binary: true });
  if (r.status !== 0) throw new Error(`cannot write ${abs}: ${String(r.stderr)}`);
}

export function slotRemove(slot, rel) {
  if (!isRemotePath(slot)) {
    fs.rmSync(path.join(slot, rel), { force: true, recursive: true });
    return;
  }
  remoteSync(slot, ["rm", "-rf", "--", slotJoin(slot, rel)]);
}

export function slotExists(slot, rel) {
  if (!isRemotePath(slot)) return fs.existsSync(path.join(slot, rel));
  return remoteSync(slot, ["test", "-e", slotJoin(slot, rel)]).status === 0;
}
