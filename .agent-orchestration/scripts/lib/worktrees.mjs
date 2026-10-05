// Orchestrator-owned working copies ("slots") + the local integration branch.
//
// Two interchangeable backends behind the same API (decided by cfg.orch.sandbox.mode):
//   docker : slots are git CLONES inside the sandbox container's /slots volume. Agents and gates run there and can
//            see nothing of the host. Git objects cross the boundary only as bundles (see docker.mjs).
//   none   : slots are git worktrees on the host (used by the mock self-test; never for real agents).
//
// Rules this module enforces in both modes:
//  - agents NEVER work in the developer's checkout;
//  - slots start from, and results land on, a local integration branch (default `agents/integration`). The
//    developer's own branches are never touched and nothing is pushed;
//  - forced resets/cleans happen ONLY inside a slot (marker file), guarded by `assertOwnedSlot`.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { git, run, remoteSync, isRemotePath } from "./proc.mjs";
import { nodeTool } from "./gates.mjs";
import { dirs } from "./paths.mjs";
import { ensureDir, readJson, writeJsonAtomic, nowIso, LeaseLock } from "./store.mjs";
import { agentEnv } from "./env.mjs";
import * as dk from "./docker.mjs";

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

/**
 * Move the pinned base (and the still-empty integration branch) to a newer commit of the developer's line.
 * Refuses unless: nothing is in flight, integration holds no agent commits, and the new commit is a
 * descendant of the current base (so no pinned work can be orphaned).
 */
export function rebaseBase(cfg, toRef) {
  const cur = resolveBase(cfg);
  const to = git(cfg.repo, ["rev-parse", "--verify", `${toRef}^{commit}`]).stdout;
  if (to === cur.sha) return { changed: false, sha: to };
  const tip = integrationTip(cfg);
  if (tip !== cur.sha) throw new Error(`integration branch holds agent commits (${tip.slice(0, 7)} != base ${cur.sha.slice(0, 7)}); merge/inspect them first`);
  const mb = git(cfg.repo, ["merge-base", cur.sha, to]).stdout;
  if (mb !== cur.sha) throw new Error(`${toRef} (${to.slice(0, 7)}) is not a descendant of the current base ${cur.sha.slice(0, 7)}`);
  git(cfg.repo, ["update-ref", integrationRef(cfg), to, tip]); // compare-and-swap
  const rec = { sha: to, ref: toRef, fromBranch: currentBranch(cfg.repo), pinnedAt: nowIso(), previous: [...(cur.previous ?? []), { sha: cur.sha, ref: cur.ref, pinnedAt: cur.pinnedAt }] };
  writeJsonAtomic(baseFile(), rec);
  return { changed: true, from: cur.sha, sha: to };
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

export const slotName = (cfg, n) => `${cfg.orch.target.slotPrefix}${n}`;
export const slotPath = (cfg, n) => (dk.isDocker(cfg) ? `${dk.SLOT_PREFIX}${slotName(cfg, n)}` : path.join(cfg.worktreeRoot, slotName(cfg, n)));

function adminDir(slot) {
  return path.resolve(slot, git(slot, ["rev-parse", "--git-dir"]).stdout);
}

export function assertOwnedSlot(cfg, slot) {
  if (dk.isDocker(cfg)) {
    if (!isRemotePath(slot) || !slot.startsWith(`${dk.SLOT_PREFIX}${cfg.orch.target.slotPrefix}`)) throw new Error(`refusing destructive git operation outside the sandbox slots: ${slot}`);
    if (remoteSync("/slots", ["test", "-f", `${slot}/.git/ao-slot`]).status !== 0) throw new Error(`not an orchestrator slot (marker missing): ${slot}`);
    return slot;
  }
  const abs = path.resolve(slot);
  const root = path.resolve(cfg.worktreeRoot) + path.sep;
  if (!abs.toLowerCase().startsWith(root.toLowerCase())) throw new Error(`refusing destructive git operation outside the slot root: ${abs}`);
  if (!fs.existsSync(path.join(adminDir(abs), "ao-slot"))) throw new Error(`not an orchestrator slot (marker missing): ${abs}`);
  return abs;
}

export function ensureSlot(cfg, n, { log = () => {} } = {}) {
  const slot = slotPath(cfg, n);
  if (dk.isDocker(cfg)) {
    dk.ensureContainer(cfg, { log });
    if (remoteSync("/slots", ["test", "-f", `${slot}/.git/ao-slot`]).status !== 0) {
      log(`creating sandbox slot ${slot}`);
      const bundle = dk.sendBundle(cfg, integrationRef(cfg));
      remoteSync("/slots", ["rm", "-rf", slot]);
      const r = remoteSync("/slots", ["git", "clone", "--quiet", "--no-checkout", bundle, slot, "-b", cfg.orch.target.integrationBranch]);
      if (r.status !== 0) throw new Error(`slot clone failed: ${String(r.stderr || r.stdout)}`);
      remoteSync(slot, ["sh", "-c", `echo '{"n":${n}}' > .git/ao-slot`]);
      dk.sanitizeSlot(slot);
    }
    return slot;
  }
  if (!fs.existsSync(path.join(slot, ".git"))) {
    ensureDir(cfg.worktreeRoot);
    git(cfg.repo, ["worktree", "add", "--detach", slot, integrationTip(cfg)]);
    fs.writeFileSync(path.join(adminDir(slot), "ao-slot"), JSON.stringify({ createdAt: nowIso(), n }));
  }
  return slot;
}

export function lockfileHash(slot) {
  if (isRemotePath(slot)) {
    const r = remoteSync(slot, ["sh", "-c", "cat package.json package-lock.json 2>/dev/null | sha256sum | cut -d' ' -f1"]);
    return (r.stdout || "").trim();
  }
  const h = crypto.createHash("sha256");
  for (const f of ["package.json", "package-lock.json"]) {
    const p = path.join(slot, f);
    h.update(fs.existsSync(p) ? fs.readFileSync(p) : "");
  }
  return h.digest("hex");
}

/** Install JS dependencies only when the lockfile changed since the last install in this slot. */
export async function ensureDeps(cfg, slot, { log = () => {}, timeoutMs = 25 * 60_000 } = {}) {
  const remoteMode = isRemotePath(slot);
  const has = (rel) => (remoteMode ? remoteSync(slot, ["test", "-e", `${slot}/${rel}`]).status === 0 : fs.existsSync(path.join(slot, rel)));
  if (!has("package-lock.json")) return { installed: false, reason: "no lockfile" };
  const want = lockfileHash(slot);
  const stampRel = ".git/ao-deps-hash";
  const stamp = remoteMode ? (remoteSync(slot, ["cat", stampRel]).stdout || "").trim() : fs.existsSync(path.join(adminDir(slot), "ao-deps-hash")) ? fs.readFileSync(path.join(adminDir(slot), "ao-deps-hash"), "utf8") : "";
  if (has("node_modules") && stamp === want) return { installed: false, reason: "up to date" };
  const writeStamp = () => (remoteMode ? remoteSync(slot, ["sh", "-c", `printf '%s' '${want}' > ${stampRel}`]) : fs.writeFileSync(path.join(adminDir(slot), "ao-deps-hash"), want));

  const npm = (args) =>
    remoteMode
      ? run("npm", args, { cwd: slot, remoteEnv: {}, timeoutMs })
      : run(process.execPath, [nodeTool("npm"), ...args], { cwd: slot, env: agentEnv(), timeoutMs });
  log(`npm ci in ${slot} (lockfile changed or first use) …`);
  const common = ["--ignore-scripts", "--no-audit", "--no-fund", "--prefer-offline"];
  const r = await npm(["ci", ...common]);
  if (r.code === 0) {
    writeStamp();
    return { installed: true, durationMs: r.durationMs };
  }
  // Safety net: a repository lockfile that is out of sync with package.json (EUSAGE) used to fail `npm ci`.
  // Fall back to `npm install`, then undo any tracked-file rewrite so the lockfile never leaks into a task diff,
  // and say so loudly — `npm ci` is the expected path.
  const drift = /EUSAGE|in sync|Missing: .* from lock file/i.test(`${r.stderr}\n${r.stdout}`);
  if (!drift) throw new Error(`npm ci failed in ${slot}: ${(r.stderr || r.stdout).slice(-800)}`);
  log(`WARNING: lockfile drift at this commit — npm ci failed, falling back to npm install in ${slot}`);
  const r2 = await npm(["install", ...common]);
  const rewritten = git(slot, ["status", "--porcelain", "--untracked-files=no"]).stdout.split("\n").filter(Boolean).map((l) => l.slice(3));
  for (const f of rewritten) git(slot, ["checkout", "--force", "--", f], { allowFail: true });
  if (r2.code !== 0) throw new Error(`npm install fallback failed in ${slot}: ${(r2.stderr || r2.stdout).slice(-800)}`);
  writeStamp();
  return { installed: true, driftFallback: true, restored: rewritten, durationMs: r.durationMs + r2.durationMs };
}

function syncIntoSlot(cfg, slot) {
  if (!dk.isDocker(cfg)) return;
  const bundle = dk.sendBundle(cfg, integrationRef(cfg));
  dk.sanitizeSlot(slot);
  git(slot, ["fetch", "--quiet", "--no-tags", bundle, `+${integrationRef(cfg)}:refs/ao/host-integration`]);
}

/** Put a slot on a fresh task branch at the current integration tip. Destructive, slot-only. */
export function prepareSlot(cfg, slot, task) {
  assertOwnedSlot(cfg, slot);
  syncIntoSlot(cfg, slot);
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
  syncIntoSlot(cfg, slot);
  git(slot, ["checkout", "--force", "--detach", integrationTip(cfg)]);
  git(slot, ["clean", "-fd"]);
}

/** Re-assert trust in a slot after agent/gate code ran in it (no-op for host worktrees). */
export function sanitizeAfterRun(cfg, slot) {
  if (dk.isDocker(cfg) && isRemotePath(slot)) dk.sanitizeSlot(slot);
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

export function commitTask(cfg, slot, task, message, base = null) {
  if (dk.isDocker(cfg)) dk.sanitizeSlot(slot);
  // Agents may commit locally inside their slot. The orchestrator's commit is the only authoritative one: squash whatever the
  // agent committed into the working tree (soft reset keeps every change) so the task always lands as ONE atomic commit.
  if (base) git(slot, ["reset", "--soft", base], { allowFail: true });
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
    if (dk.isDocker(cfg)) syncIntoSlot(cfg, slot); // make sure the slot knows the current tip
    const mb = git(slot, ["merge-base", commit, tip]).stdout;
    if (mb === tip) {
      let ref = null;
      if (dk.isDocker(cfg)) {
        const branch = git(slot, ["rev-parse", "--abbrev-ref", "HEAD"]).stdout;
        ref = dk.pullCommit(cfg, slot, branch, tip, commit); // bundle → host, fsck-verified, hash-checked
      }
      try {
        git(cfg.repo, ["update-ref", integrationRef(cfg), commit, tip]); // CAS: fails if tip moved
      } finally {
        if (ref) dk.dropRef(cfg, ref);
      }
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
