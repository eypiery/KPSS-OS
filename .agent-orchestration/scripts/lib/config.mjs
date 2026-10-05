// Loads + validates configuration and resolves the target repository.
import fs from "node:fs";
import path from "node:path";
import { dirs, mainCheckout } from "./paths.mjs";
import { readJson } from "./store.mjs";
import { configureRemote } from "./docker.mjs";

export function loadConfig(overrides = {}) {
  const orch = readJson(path.join(dirs.config, "orchestration.json"));
  const gates = readJson(path.join(dirs.config, "quality-gates.json"));
  const auth = readJson(path.join(dirs.config, "authorization.json"));
  const merged = { ...orch, ...overrides.orch };
  if (overrides.orch?.target) merged.target = { ...orch.target, ...overrides.orch.target };
  if (overrides.orch?.concurrency) merged.concurrency = { ...orch.concurrency, ...overrides.orch.concurrency };

  const repo = path.resolve(process.env.AO_REPO || overrides.repo || merged.target.repo || mainCheckout());
  if (!fs.existsSync(path.join(repo, ".git"))) throw new Error(`target repo is not a git checkout: ${repo}`);
  const worktreeRoot = path.resolve(process.env.AO_WORKTREE_ROOT || overrides.worktreeRoot || merged.target.worktreeRoot);
  // authFile: where the human-owned authorization lives on disk (null when a caller supplies `auth` in memory, e.g. the self-test)
  const cfg = { orch: merged, gates: overrides.gates ?? gates, auth: overrides.auth ?? auth, authFile: overrides.auth ? null : path.join(dirs.config, "authorization.json"), repo, worktreeRoot };
  configureRemote(cfg); // docker mode: slot paths (/slots/...) are executed inside the sandbox container
  return cfg;
}

export const minutes = (m) => Math.round(m * 60_000);
