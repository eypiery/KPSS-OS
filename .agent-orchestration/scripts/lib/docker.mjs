// Docker sandbox: the ONLY place where agents and quality gates execute when sandbox.mode === "docker".
//
// What the container is (see sandbox/Dockerfile): unprivileged user, read-only root filesystem, every Linux
// capability dropped, no-new-privileges, pid/memory/cpu limits, NO bind mounts and no docker.sock. Its only
// writable state is two named volumes: /slots (git clones of the integration branch) and /home/agent
// (provider logins + caches). Nothing on the Windows host — .env files, other projects, SSH keys, browser or
// Windows credential stores, the developer's own git repository — exists inside it, so there is nothing to
// "deny": it cannot be named, let alone read.
//
// Git objects travel as bundles (host → slot: the integration branch; slot → host: the task commit). The host
// never runs git inside an agent-writable repository, so a tampered .git/config or hook cannot execute on the host.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { git, remoteSync, setRemote } from "./proc.mjs";
import { aoHome } from "./env.mjs";
import { ensureDir } from "./store.mjs";

export const SLOT_PREFIX = "/slots/";

export const isDocker = (cfg) => cfg.orch.sandbox?.mode === "docker";

export function configureRemote(cfg) {
  setRemote(isDocker(cfg) ? { prefix: SLOT_PREFIX, container: cfg.orch.sandbox.container } : null);
}

export function docker(args, { input, binary = false, timeoutMs = 120_000 } = {}) {
  return spawnSync("docker", args, { encoding: binary ? null : "utf8", input, windowsHide: true, timeout: timeoutMs, maxBuffer: 512 * 1024 * 1024 });
}

export function dockerAvailable() {
  const r = docker(["info", "--format", "{{.ServerVersion}}"], { timeoutMs: 20_000 });
  return r.status === 0;
}

export function inspect(cfg) {
  const r = docker(["inspect", cfg.orch.sandbox.container]);
  if (r.status !== 0) return null;
  try {
    return JSON.parse(r.stdout)[0];
  } catch {
    return null;
  }
}

export function imagePresent(cfg) {
  return docker(["image", "inspect", cfg.orch.sandbox.image]).status === 0;
}

export function buildImage(cfg, sandboxDir, { log = () => {} } = {}) {
  log(`building image ${cfg.orch.sandbox.image} (network required, ~2 min)`);
  const r = spawnSync("docker", ["build", "-t", cfg.orch.sandbox.image, sandboxDir], { stdio: "inherit", windowsHide: true });
  if (r.status !== 0) throw new Error("docker build failed");
}

/** Create (or start) the hardened container. Idempotent. */
export function ensureContainer(cfg, { log = () => {} } = {}) {
  const sb = cfg.orch.sandbox;
  const info = inspect(cfg);
  if (info?.State?.Running) return info;
  if (info) {
    log(`starting container ${sb.container}`);
    docker(["start", sb.container]);
    return inspect(cfg);
  }
  if (!imagePresent(cfg)) throw new Error(`sandbox image ${sb.image} is missing: run npm run agents:sandbox:build`);
  for (const v of Object.values(sb.volumes)) docker(["volume", "create", v]);
  log(`creating container ${sb.container}`);
  const args = [
    "run", "-d", "--name", sb.container, "--restart", "unless-stopped",
    "--user", "1000:1000", "--read-only", "--tmpfs", "/tmp:rw,exec,nosuid,nodev,size=4g,mode=1777",
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
    "--pids-limit", String(sb.pidsLimit), "--memory", sb.memory, "--cpus", String(sb.cpus),
    "--add-host", "host.docker.internal:127.0.0.1",
    "-v", `${sb.volumes.slots}:/slots`, "-v", `${sb.volumes.home}:/home/agent`,
    sb.image,
  ];
  const r = docker(args);
  if (r.status !== 0) throw new Error(`docker run failed: ${(r.stderr || "").trim()}`);
  return inspect(cfg);
}

export function removeContainer(cfg) {
  return docker(["rm", "-f", cfg.orch.sandbox.container]);
}

/** Audit the live container against the hardening contract (used by preflight and the sandbox test). */
export function auditContainer(cfg) {
  const info = inspect(cfg);
  const checks = [];
  const add = (ok, name, detail) => checks.push({ ok, name, detail });
  if (!info) return [{ ok: false, name: "container", detail: "not created" }];
  const h = info.HostConfig ?? {};
  add(!!info.State?.Running, "running", info.State?.Status);
  add(info.Config?.User === "1000:1000", "unprivileged user", info.Config?.User);
  add(h.ReadonlyRootfs === true, "read-only root filesystem", String(h.ReadonlyRootfs));
  add((h.CapDrop ?? []).includes("ALL") && !(h.CapAdd?.length), "all capabilities dropped", `drop=${(h.CapDrop ?? []).join(",")} add=${(h.CapAdd ?? []).join(",")}`);
  add((h.SecurityOpt ?? []).some((o) => /no-new-privileges/.test(o)), "no-new-privileges", (h.SecurityOpt ?? []).join(","));
  add(h.Privileged !== true, "not privileged", String(h.Privileged));
  const binds = (info.Mounts ?? []).filter((m) => m.Type === "bind");
  add(binds.length === 0, "no host bind mounts", binds.map((m) => m.Source).join(",") || "none");
  const vols = (info.Mounts ?? []).filter((m) => m.Type === "volume").map((m) => `${m.Name}:${m.Destination}`);
  add(vols.length === 2, "only the two named volumes", vols.join(","));
  add(!(info.Mounts ?? []).some((m) => /docker\.sock/.test(m.Source ?? "")), "no docker.sock", "");
  add((h.PidsLimit ?? 0) > 0, "pid limit", String(h.PidsLimit));
  add((h.Memory ?? 0) > 0, "memory limit", `${Math.round((h.Memory ?? 0) / 2 ** 30)} GiB`);
  return checks;
}

/* --------------------------------------------------------------- data transfer ------------- */

const CTR = (cfg) => cfg.orch.sandbox.container;

export function ctrPut(cfg, ctrPath, buf) {
  const r = remoteSync("/slots", ["sh", "-c", 'mkdir -p "$(dirname "$1")" && cat > "$1"', "sh", ctrPath], { input: buf, binary: true });
  if (r.status !== 0) throw new Error(`write ${ctrPath} failed: ${String(r.stderr)}`);
}

export function ctrGet(cfg, ctrPath) {
  const r = remoteSync("/slots", ["cat", "--", ctrPath], { binary: true });
  if (r.status !== 0) throw new Error(`read ${ctrPath} failed: ${String(r.stderr)}`);
  return r.stdout;
}

/** Full bundle of the integration branch → /slots/.ao/in.bundle inside the container. */
export function sendBundle(cfg, integrationRef, extraRefs = []) {
  const tmp = path.join(ensureDir(path.join(aoHome(), "run")), `in-${crypto.randomBytes(4).toString("hex")}.bundle`);
  git(cfg.repo, ["bundle", "create", tmp, integrationRef, ...extraRefs]);
  try {
    ctrPut(cfg, "/slots/.ao/in.bundle", fs.readFileSync(tmp));
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return "/slots/.ao/in.bundle";
}

const SAFE_CONFIG = [
  "[core]",
  "\trepositoryformatversion = 0",
  "\tfilemode = true",
  "\tbare = false",
  "\tlogallrefupdates = true",
  "\tautocrlf = false",
  "\tlongpaths = true",
  "\thooksPath = /dev/null",
  "\tfsmonitor = false",
  "",
].join("\n");

/** Rewrite .git/config and drop hooks/attributes: an agent-writable repository is never trusted as-is. */
export function sanitizeSlot(slot) {
  const r = remoteSync(
    "/slots",
    ["sh", "-c", 'cd "$1" && rm -rf .git/hooks .git/info/attributes && mkdir -p .git/hooks && cat > .git/config', "sh", slot],
    { input: SAFE_CONFIG },
  );
  if (r.status !== 0) throw new Error(`sanitizing ${slot} failed: ${String(r.stderr)}`);
}

/** Bring a task commit from a slot into the HOST repository as a plain ref (objects verified by fsck). */
export function pullCommit(cfg, slot, branch, baseSha, commit) {
  const id = crypto.randomBytes(5).toString("hex");
  const out = `/slots/.ao/out-${id}.bundle`;
  const r = remoteSync(slot, ["git", "-c", "core.hooksPath=/dev/null", "bundle", "create", out, `refs/heads/${branch}`, `^${baseSha}`]);
  if (r.status !== 0) throw new Error(`bundle create failed: ${String(r.stderr || r.stdout)}`);
  const host = path.join(ensureDir(path.join(aoHome(), "run")), `out-${id}.bundle`);
  fs.writeFileSync(host, ctrGet(cfg, out));
  remoteSync("/slots", ["rm", "-f", out]);
  const ref = `refs/ao/incoming/${id}`;
  try {
    git(cfg.repo, ["-c", "transfer.fsckObjects=true", "fetch", "--quiet", host, `refs/heads/${branch}:${ref}`]);
    const got = git(cfg.repo, ["rev-parse", "--verify", ref]).stdout;
    if (got !== commit) throw new Error(`pulled commit ${got.slice(0, 7)} does not match expected ${commit.slice(0, 7)}`);
  } finally {
    fs.rmSync(host, { force: true });
  }
  return ref;
}

export function dropRef(cfg, ref) {
  git(cfg.repo, ["update-ref", "-d", ref], { allowFail: true });
}

/** Provider login state inside the container (files only; values are never read). */
export function loginState(cfg) {
  const probe = (p) => remoteSync("/slots", ["test", "-s", p]).status === 0;
  return { claude: probe("/home/agent/.claude/.credentials.json") || probe("/home/agent/.claude.json"), codex: probe("/home/agent/.codex/auth.json") };
}
