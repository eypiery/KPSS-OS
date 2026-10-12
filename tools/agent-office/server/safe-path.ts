// Every file the bridge reads is resolved through here. Paths are built by the bridge itself from a fixed list
// plus ids taken from orchestrator state; ids are validated, the result must stay inside the root, and
// credential-like files are refused even inside it.
import fs from "node:fs";
import path from "node:path";

export class PathRejected extends Error {}

/** Task / slice / plan ids as the orchestrator writes them (e.g. W4-I-T01). */
export const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const DENIED_NAME = /(^|[\\/])(\.env(\..*)?|\.npmrc|\.netrc|\.git-credentials|credentials(\.json)?|.*\.(pem|key|p12|pfx)|id_[a-z0-9]+|auth\.json|token(s)?\.json|cookies?(\.[a-z]+)?|secrets?(\.[a-z]+)?)$/i;

export function assertSafeId(id: string): string {
  if (!SAFE_ID.test(id) || id.includes("..")) throw new PathRejected(`unsafe id: ${JSON.stringify(id).slice(0, 80)}`);
  return id;
}

/** Joins `segments` under `root` and proves the result stays inside it. */
export function resolveInside(root: string, ...segments: string[]): string {
  for (const seg of segments) {
    if (seg.includes("\0")) throw new PathRejected("NUL byte in path");
    if (path.isAbsolute(seg) || /^[A-Za-z]:/.test(seg)) throw new PathRejected(`absolute segment refused: ${seg}`);
    if (seg.split(/[\\/]/).includes("..")) throw new PathRejected(`traversal refused: ${seg}`);
  }
  const base = path.resolve(root);
  const target = path.resolve(base, ...segments);
  const rel = path.relative(base, target);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new PathRejected(`outside root: ${segments.join("/")}`);
  if (DENIED_NAME.test(target)) throw new PathRejected(`credential-like file refused: ${path.basename(target)}`);
  return target;
}

/** Like resolveInside, but also follows symlinks and re-checks containment (a link must not lead outside). */
export function realInside(root: string, ...segments: string[]): string | null {
  const target = resolveInside(root, ...segments);
  if (!fs.existsSync(target)) return null;
  const realRoot = fs.realpathSync(root);
  const real = fs.realpathSync(target);
  const rel = path.relative(realRoot, real);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new PathRejected(`symlink leads outside root: ${segments.join("/")}`);
  if (DENIED_NAME.test(real)) throw new PathRejected(`credential-like file refused: ${path.basename(real)}`);
  return real;
}
