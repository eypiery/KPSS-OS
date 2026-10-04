// Orchestrator-owned git worktrees ("slots") + the local integration branch.
//
// Rules this module enforces:
//  - agents NEVER work in the developer's checkout; each task runs in a slot worktree that lives
//    under cfg.worktreeRoot (a SHORT path outside the repo tree: LongPathsEnabled=0 on this host,
//    repo paths reach 146 chars, and tsc/eslint in the main checkout would otherwise scan them);
//  - slots are created from, and results land on, a local integration branch (default
//    `agents/integration`). The developer's own branches are never touched, nothing is pushed;
//  - forced resets/cleans happen ONLY inside a slot (marker in the worktree's git admin dir),
//    never on any other path — `assertOwnedSlot` guards every destructive call.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { git, run } from "./proc.mjs";
import { nodeTool } from "./gates.mjs";
import { dirs } from "./paths.mjs";
import { ensureDir, readJson, writeJsonAtomic, nowIso, LeaseLock } from "./store.mjs";
import { agentEnv } from "./env.mjs";

const baseFile = () => path.join(ensureDir(dirs.state), "base.json");

export function currentBranch(repo) {
  return git(repo, ["branch", "--show-current"]).stdout || "(detached)";
}

/** Pin the base commit once (HEAD of the developer's checkout at first start unless configured). */
export function resolveBase(cfg) {
  const pinned = readJson(baseFile(), null);
  if (pinned) return pinned;
  const ref = cfg.orch.target.baseRef || "HEAD";
  const sha = git(cfg.repo, ["rev-parse", "--verify", `${ref}^{commit}`]).stdout;
  const rec = { sha, ref, fromBranch: currentBranch(cfg.repo), pinnedAt: nowIso() };
  writeJsonAtomic(baseFile(), rec);
  return rec;
}

export const integrationRef = (cfg) => `refs/heads/${cfg.orch.target.integrationBranch}`;

export function ensureIntegration(cfg) {
  const ref = integrationRef(cfg);
  const exists = git(cfg.repo, ["rev-parse", "--verify", "--quiet", ref], { allowFail: true });
  if (exists.code === 0) return exists.stdout;
  const base = resolveBase(cfg);
  git(cfg.repo, ["update-ref", ref, base.sha, ""]); // "" = must not exist yet
  return base.sha;
}

export const integrationTip = (cfg) => git(cfg.repo, ["rev-parse", "--verify", integrationRef(cfg)]).stdout;

/* ---------------------------------------------------------------- slots -------------- */

export const slotPath = (cfg, n) => path.join(cfg.worktreeRoot, `${cfg.orch.target.slotPrefix}${n}`);

function adminDir(slot) {
  return path.resolve(slot, git(slot, ["rev-parse", "--git-dir"]).stdout);
}

export function assertOwnedSlot(cfg, slot) {
  const abs = path.resolve(slot);
  const root = path.resolve(cfg.worktreeRoot) + path.sep;
  if (!abs.toLowerCase().startsWith(root.toLowerCase())) throw new Error(`refusing destructive git operation outside the slot root: ${abs}`);
  if (!fs.existsSync(path.join(adminDir(abs), "ao-slot"))) throw new Error(`not an orchestrator slot (marker missing): ${abs}`);
  return abs;
}

export function ensureSlot(cfg, n) {
  const slot = slotPath(cfg, n);
  if (!fs.existsSync(path.join(slot, ".git"))) {
    ensureDir(cfg.worktreeRoot);
    git(cfg.repo, ["worktree", "add", "--detach", slot, integrationTip(cfg)]);
    fs.writeFileSync(path.join(adminDir(slot), "ao-slot"), JSON.stringify({ createdAt: nowIso(), n }));
  }
  return slot;
}

export function lockfileHash(slot) {
  const h = crypto.createHash("sha256");
  for (const f of ["package.json", "package-lock.json"]) {
    const p = path.join(slot, f);
    h.update(fs.existsSync(p) ? fs.readFileSync(p) : "");
  }
  return h.digest("hex");
}

/** Install JS dependencies only when the lockfile changed since the last install in this slot. */
export async function ensureDeps(cfg, slot, { log = () => {}, timeoutMs = 20 * 60_000 } = {}) {
  if (!fs.existsSync(path.join(slot, "package-lock.json"))) return { installed: false, reason: "no lockfile" };
  const stamp = path.join(adminDir(slot), "ao-deps-hash");
  const want = lockfileHash(slot);
  if (fs.existsSync(path.join(slot, "node_modules")) && fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8") === want) {
    return { installed: false, reason: "up to date" };
  }
  log(`npm ci in ${slot} (lockfile changed or first use) …`);
  const r = await run(process.execPath, [nodeTool("npm"), "ci", "--ignore-scripts", "--no-audit", "--no-fund", "--prefer-offline"], {
    cwd: slot,
    env: agentEnv(),
    timeoutMs,
  });
  if (r.code === 0) {
    fs.writeFileSync(stamp, want);
    return { installed: true, durationMs: r.durationMs };
  }
  // The repository's own lockfile can be out of sync with package.json at a given commit (seen at
  // f84052c: `npm ci` fails with EUSAGE). Fall back to `npm install` (lockfile-first resolution),
  // then undo any tracked-file rewrite inside the slot so the lockfile never leaks into a task diff.
  const drift = /EUSAGE|in sync|Missing: .* from lock file/i.test(`${r.stderr}\n${r.stdout}`);
  if (!drift) throw new Error(`npm ci failed in ${slot}: ${(r.stderr || r.stdout).slice(-800)}`);
  log(`lockfile drift at this commit — falling back to npm install in ${slot}`);
  const r2 = await run(process.execPath, [nodeTool("npm"), "install", "--ignore-scripts", "--no-audit", "--no-fund", "--prefer-offline"], {
    cwd: slot,
    env: agentEnv(),
    timeoutMs,
  });
  const rewritten = git(slot, ["status", "--porcelain", "--untracked-files=no"]).stdout.split("\n").filter(Boolean).map((l) => l.slice(3));
  for (const f of rewritten) git(slot, ["checkout", "--force", "--", f], { allowFail: true });
  if (r2.code !== 0) throw new Error(`npm install fallback failed in ${slot}: ${(r2.stderr || r2.stdout).slice(-800)}`);
  fs.writeFileSync(stamp, want);
  return { installed: true, driftFallback: true, restored: rewritten, durationMs: r.durationMs + r2.durationMs };
}

/** Put a slot on a fresh task branch at the current integration tip. Destructive, slot-only. */
export function prepareSlot(cfg, slot, task) {
  assertOwnedSlot(cfg, slot);
  const tip = integrationTip(cfg);
  const branch = `${cfg.orch.target.taskBranchPrefix}${task.id}`;
  git(slot, ["checkout", "--force", "--detach", tip]);
  git(slot, ["clean", "-fd"]); // no -x: ignored node_modules survive
  git(slot, ["branch", "-f", branch, tip]);
  git(slot, ["checkout", "--force", branch]);
  return { branch, base: tip };
}

export function releaseSlot(cfg, slot) {
  assertOwnedSlot(cfg, slot);
  git(slot, ["checkout", "--force", "--detach", integrationTip(cfg)]);
  git(slot, ["clean", "-fd"]);
}

/* ---------------------------------------------------------------- inspection --------- */

/** Changed paths in a slot relative to `baseSha`: [{status:'A'|'M'|'D'|'R', path, oldPath?}] incl. untracked. */
export function changedFiles(slot, baseSha) {
  const out = [];
  const seen = new Set();
  const diff = git(slot, ["diff", "--name-status", "-M", baseSha]).stdout;
  for (const line of diff.split("\n").filter(Boolean)) {
    const [st, a, b] = line.split("\t");
    const entry = st.startsWith("R") ? { status: "R", path: b, oldPath: a } : { status: st[0], path: a };
    out.push(entry);
    seen.add(entry.path);
  }
  const untracked = git(slot, ["ls-files", "--others", "--exclude-standard"]).stdout;
  for (const p of untracked.split("\n").filter(Boolean)) if (!seen.has(p)) out.push({ status: "A", path: p });
  return out;
}

export function diffText(slot, baseSha, { maxBytes = 400_000 } = {}) {
  git(slot, ["add", "-N", "."], { allowFail: true }); // make untracked files visible to `git diff`
  const d = git(slot, ["diff", "-M", "--no-color", baseSha]).stdout;
  return d.length > maxBytes ? `${d.slice(0, maxBytes)}\n… [diff truncated at ${maxBytes} bytes]` : d;
}

export function diffStat(slot, baseSha) {
  git(slot, ["add", "-N", "."], { allowFail: true });
  const s = git(slot, ["diff", "--shortstat", baseSha]).stdout;
  const m = s.match(/(\d+) insertions?\(\+\)/);
  const d = s.match(/(\d+) deletions?\(-\)/);
  return { added: m ? Number(m[1]) : 0, deleted: d ? Number(d[1]) : 0, text: s };
}

/* ---------------------------------------------------------------- commit + integrate --- */

export function commitTask(cfg, slot, task, message) {
  git(slot, ["add", "-A"]);
  const status = git(slot, ["status", "--porcelain"]).stdout;
  if (!status) throw new Error("nothing to commit");
  const trailer = cfg.orch.git.commitTrailer ? `\n\n${cfg.orch.git.commitTrailer}` : "";
  git(slot, [
    "-c", "user.name=agent-orchestration",
    "-c", "user.email=agent-orchestration@local.invalid",
    "-c", "commit.gpgsign=false",
    "commit", "-q", "--no-verify", "-m", `${message}${trailer}`,
  ]);
  return git(slot, ["rev-parse", "HEAD"]).stdout;
}

const integrationMutex = (owner) => new LeaseLock(path.join(ensureDir(dirs.locks), "integration.lock"), owner);

/**
 * Fast-forward the integration branch to `commit` (compare-and-swap). If integration advanced
 * meanwhile, rebase the task commit onto the new tip first. Returns
 *  { ok:true, commit } | { ok:false, reason:'conflict'|'busy'|'needs-regate', newCommit? }.
 */
export function integrate(cfg, slot, commit, owner) {
  assertOwnedSlot(cfg, slot);
  const lock = integrationMutex(owner);
  if (!lock.acquire(120_000)) return { ok: false, reason: "busy" };
  try {
    const tip = integrationTip(cfg);
    const mb = git(slot, ["merge-base", commit, tip]).stdout;
    if (mb === tip) {
      git(cfg.repo, ["update-ref", integrationRef(cfg), commit, tip]); // CAS: fails if tip moved
      return { ok: true, commit };
    }
    const r = git(slot, ["rebase", tip], { allowFail: true });
    if (r.code !== 0) {
      git(slot, ["rebase", "--abort"], { allowFail: true });
      return { ok: false, reason: "conflict" };
    }
    return { ok: false, reason: "needs-regate", newCommit: git(slot, ["rev-parse", "HEAD"]).stdout };
  } finally {
    lock.release();
  }
}
