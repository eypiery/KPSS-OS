// Environment hygiene for every child process the orchestration layer starts.
//
// Child processes (agent CLIs, quality-gate commands, Agent Canvas) get an ALLOWLISTED
// environment instead of a copy of ours. Reasons:
//  - our own shell may carry CLAUDE_CODE_* session variables that confuse a nested `claude`;
//  - project / provider secrets (SUPABASE_*, DATABASE_URL*, *_API_KEY, tokens) must never be
//    handed to an autonomous agent implicitly.
// Anything an agent genuinely needs is added explicitly via `extra`.
import os from "node:os";
import path from "node:path";

const ALLOW = [
  "PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "COMSPEC", "OS", "SYSTEMDRIVE",
  "USERNAME", "USERDOMAIN", "USERPROFILE", "HOMEDRIVE", "HOMEPATH",
  "APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMW6432",
  "COMMONPROGRAMFILES", "COMMONPROGRAMFILES(X86)", "COMMONPROGRAMW6432",
  "TEMP", "TMP", "COMPUTERNAME", "NUMBER_OF_PROCESSORS",
  "PROCESSOR_ARCHITECTURE", "PROCESSOR_IDENTIFIER", "PROCESSOR_LEVEL", "PROCESSOR_REVISION",
  "JAVA_HOME", "LANG", "LC_ALL", "TERM", "PYTHONIOENCODING", "NO_COLOR",
];

/** Names that must never be forwarded even if someone adds them to `extra` by accident. */
const DENY = /(^|_)(SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|CREDENTIAL|SERVICE_?ROLE)S?($|_)|^DATABASE_URL|SUPABASE_|^CLAUDE_CODE_|^CLAUDECODE$/i;

export function scrubbedEnv(extra = {}) {
  const out = {};
  const allow = new Set(ALLOW);
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && allow.has(name.toUpperCase())) out[name] = value;
  }
  for (const [name, value] of Object.entries(extra)) {
    if (value === undefined || value === null) continue;
    out[name] = String(value);
  }
  return out;
}

/** Environment for agent/gate processes: scrubbed + hard refusal of secret-looking extras. */
export function agentEnv(extra = {}) {
  for (const name of Object.keys(extra)) {
    if (DENY.test(name)) {
      throw new Error(`refusing to forward secret-looking variable "${name}" to an agent/gate process`);
    }
  }
  // AO_AGENT_PROCESS marks every agent/gate process tree: such a process can never open a continuous session (continuous.mjs)
  return scrubbedEnv({ CI: "1", FORCE_COLOR: "0", ...extra, AO_AGENT_PROCESS: "1" });
}

export function userHome() {
  return process.env.USERPROFILE || os.homedir();
}

/** Machine-level (outside the repo) home of everything that must not be committed. */
export function aoHome() {
  return process.env.AO_HOME || path.join(userHome(), ".agent-orchestration");
}
