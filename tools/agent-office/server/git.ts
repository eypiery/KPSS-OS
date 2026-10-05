// Read-only git access. There is no generic "run git" function: only the two fixed queries below exist, each
// with a fixed argument shape, run through execFile (no shell) with a timeout and a scrubbed environment.
import { execFile } from "node:child_process";

const REF = /^(refs\/heads\/)?[A-Za-z0-9][A-Za-z0-9._\/-]{0,200}$/;
const SHA = /^[0-9a-f]{40}$/;

export type GitRunner = (args: readonly string[], cwd: string) => Promise<string | null>;

/** The ONLY subcommands this module ever passes to git. */
export const GIT_ALLOWLIST = new Set(["rev-parse", "log"]);

export const execGit: GitRunner = (args, cwd) =>
  new Promise((resolve) => {
    if (!GIT_ALLOWLIST.has(args[0] ?? "")) return resolve(null);
    execFile(
      "git",
      ["--no-pager", "-c", "core.fsmonitor=false", ...args],
      { cwd, timeout: 4000, maxBuffer: 64 * 1024, windowsHide: true, env: { PATH: process.env.PATH ?? "", SYSTEMROOT: process.env.SYSTEMROOT ?? "", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" } },
      (err, stdout) => resolve(err ? null : stdout.trim()),
    );
  });

export function isSafeRef(ref: string): boolean {
  return REF.test(ref) && !ref.includes("..") && !ref.startsWith("-");
}

export async function revParse(run: GitRunner, cwd: string, ref: string): Promise<string | null> {
  if (!isSafeRef(ref)) return null;
  const out = await run(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], cwd);
  return out && SHA.test(out) ? out : null;
}

export async function commitInfo(run: GitRunner, cwd: string, sha: string): Promise<{ subject: string; at: string } | null> {
  if (!SHA.test(sha)) return null;
  const out = await run(["log", "-1", "--format=%cI%x1f%s", sha, "--"], cwd);
  if (!out) return null;
  const [at, subject] = out.split("\x1f");
  return at && subject !== undefined ? { at, subject: subject.slice(0, 200) } : null;
}

/** Files of one commit (`git log -1 --name-only`), for the structured handoff. Uses only the allowlisted `log`. */
export async function commitFiles(run: GitRunner, cwd: string, sha: string, max = 60): Promise<string[] | null> {
  if (!/^[0-9a-f]{7,40}$/.test(sha)) return null;
  const out = await run(["log", "-1", "--name-only", "--format=", sha, "--"], cwd);
  if (out === null) return null;
  return out.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, max);
}
