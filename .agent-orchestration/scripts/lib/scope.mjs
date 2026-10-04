// Mechanical scope / safety guard applied to every task diff BEFORE any agent judges it.
// Cheap, deterministic, and impossible to talk around: it reads git, not the agent's report.
import { git } from "./proc.mjs";
import { matchesAny } from "./glob.mjs";
import { changedFiles, diffStat } from "./worktrees.mjs";

const SECRET_PATTERNS = [
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/,
  /\bsk-[A-Za-z0-9]{32,}\b/,
  /\bsb_secret_[A-Za-z0-9_-]{20,}\b/,
  /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/, // JWT (service_role/anon keys)
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /postgres(?:ql)?:\/\/[^\s:@/]+:[^\s:@/]{3,}@(?!localhost|127\.0\.0\.1|postgres|db|host\.docker\.internal)[^\s/]+/i,
];

const TEST_FILE = /(\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)__tests__\/|(^|\/)src\/test\/|Tests?\.java$|IT\.java$)/;

export function isTestFile(p) {
  return TEST_FILE.test(p);
}

/**
 * @returns {{ok:boolean, violations:{rule:string, path?:string, detail:string}[], files:object[], stat:object}}
 */
export function checkScope(cfg, slot, baseSha, task, { testsOnly = false } = {}) {
  const safety = cfg.orch.safety;
  const files = changedFiles(slot, baseSha);
  const violations = [];
  const v = (rule, detail, path) => violations.push({ rule, detail, ...(path ? { path } : {}) });

  if (files.length > safety.maxChangedFilesPerTask) v("size", `${files.length} files changed (max ${safety.maxChangedFilesPerTask})`);
  const stat = diffStat(slot, baseSha);
  if (stat.added + stat.deleted > safety.maxDiffLinesPerTask) v("size", `${stat.added + stat.deleted} diff lines (max ${safety.maxDiffLinesPerTask})`);

  for (const f of files) {
    const touched = [f.path, ...(f.oldPath ? [f.oldPath] : [])];
    for (const p of touched) {
      if (matchesAny(safety.forbiddenPaths, p) && !matchesAny(task.allowedFiles, p)) v("forbidden-path", "path is on the forbidden list and not explicitly allowed by the approved plan", p);
      else if (!matchesAny(task.allowedFiles, p)) v("out-of-scope", "path is outside the task's allowedFiles", p);
      if (testsOnly && !isTestFile(p)) v("tester-scope", "the tester may only touch test files", p);
      if (matchesAny(safety.appendOnlyPaths, p) && f.status !== "A") v("append-only", `existing migration/conformance history must never be edited or removed (status ${f.status})`, p);
      if (safety.forbidTestWeakening && isTestFile(p) && f.status === "D") v("test-deleted", "deleting a test file is forbidden", p);
    }
  }

  // diff-content rules (added lines only)
  const patch = git(slot, ["diff", "--no-color", "-U0", baseSha], { allowFail: true }).stdout;
  let currentFile = "";
  let removedAssertions = 0;
  let addedAssertions = 0;
  for (const line of patch.split("\n")) {
    if (line.startsWith("+++ b/")) currentFile = line.slice(6);
    else if (line.startsWith("--- ")) continue;
    else if (line.startsWith("+") && !line.startsWith("+++")) {
      const text = line.slice(1);
      if (safety.blockOnSecretLikeContent && SECRET_PATTERNS.some((re) => re.test(text))) v("secret-like-content", "added line looks like a credential/token/private key", currentFile);
      if (safety.forbidTestWeakening && isTestFile(currentFile) && /\b(?:it|test|describe)\.(?:skip|only|todo)\b|\bxit\(|\bxdescribe\(|@Disabled\b|@Ignore\b/.test(text)) {
        v("test-weakened", "added skip/only/todo/@Disabled to a test", currentFile);
      }
      if (isTestFile(currentFile) && /\b(?:expect|assert\w*)\s*\(/.test(text)) addedAssertions++;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      if (isTestFile(currentFile) && /\b(?:expect|assert\w*)\s*\(/.test(line.slice(1))) removedAssertions++;
    }
  }
  if (safety.forbidTestWeakening && removedAssertions > addedAssertions + 2) {
    v("test-weakened", `net assertions removed from tests (-${removedAssertions} / +${addedAssertions}); weakening tests to get green is forbidden`);
  }

  return { ok: violations.length === 0, violations, files, stat };
}

export function changedFilesMatching(files, patterns, excluding = []) {
  return files.filter((f) => f.status !== "D" && matchesAny(patterns, f.path) && !matchesAny(excluding, f.path)).map((f) => f.path);
}
