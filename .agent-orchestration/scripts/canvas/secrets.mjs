// Windows DPAPI (current-user scope) secret store. Secrets live OUTSIDE the repository, in
// %USERPROFILE%\.agent-orchestration\secrets\<name>.dpapi, encrypted so that only this Windows
// user on this machine can decrypt them. Values are never logged and never written in plaintext.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { aoHome } from "../lib/env.mjs";

export function secretsDir() {
  return path.join(aoHome(), "secrets");
}

function ps(script, input) {
  const r = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
    { encoding: "utf8", windowsHide: true, input },
  );
  if (r.status !== 0) throw new Error(`powershell DPAPI call failed: ${(r.stderr || "").trim().split("\n")[0]}`);
  return r.stdout.replace(/\r?\n$/, "");
}

export function secretPath(name) {
  return path.join(secretsDir(), `${name}.dpapi`);
}

export function hasSecret(name) {
  return fs.existsSync(secretPath(name));
}

export function writeSecret(name, value) {
  fs.mkdirSync(secretsDir(), { recursive: true });
  // value travels via stdin only (not argv, not env) so it never shows up in process listings.
  const blob = ps("$v = [Console]::In.ReadToEnd().Trim(); ConvertTo-SecureString $v -AsPlainText -Force | ConvertFrom-SecureString", value);
  fs.writeFileSync(secretPath(name), blob, { encoding: "ascii", mode: 0o600 });
}

export function readSecret(name) {
  const file = secretPath(name);
  if (!fs.existsSync(file)) throw new Error(`secret "${name}" not found (${file}); run: npm run agents:canvas:init`);
  const blob = fs.readFileSync(file, "ascii").trim();
  return ps(
    "$b = [Console]::In.ReadToEnd().Trim(); $s = ConvertTo-SecureString $b; " +
      "[Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))",
    blob,
  );
}

export function ensureSecret(name, bytes = 32) {
  if (hasSecret(name)) return false;
  writeSecret(name, crypto.randomBytes(bytes).toString("hex"));
  return true;
}
