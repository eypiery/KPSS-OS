/**
 * @fileoverview FP-SEC: Secret hygiene & client-bundle leakage guard.
 *
 * Verifies:
 *  1. `.env*.local` is gitignored (via `.env*` rule in `.gitignore`).
 *  2. No tracked non-test source/config file contains JWTs, `sk-` / `nvapi-` /
 *     `sbp_` / `sb_secret_` / `AKIA` keys, PEM private keys, or non-localhost /
 *     non-compose credentialed database URLs.
 *  3. Client components (`"use client"`) never import server-only env/admin/service-edge
 *     modules or reference server secrets.
 *  4. Every `NEXT_PUBLIC_*` variable in non-test runtime code and `.env.example`
 *     belongs strictly to the explicit allowlist (anon key, Supabase URL, site URL,
 *     MapTiler key).
 *  5. `.env.example` (when present) contains no live secrets or credentialed remote DB URLs.
 *  6. Structured log redaction (`redactSensitiveData`) and audit redaction (`scanForSecrets`)
 *     strip/flag canary tokens, `x-service-auth`, `service_role`, passwords, and DB URLs.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { redactSensitiveData } from "../../../packages/service-core/src/logging";
import { scanForSecrets } from "../../lib/migration/audit/redaction";

const REPO_ROOT = path.resolve(__dirname, "../../..");

const ALLOWED_NEXT_PUBLIC_VARS = new Set([
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_SITE_URL",
  "NEXT_PUBLIC_MAPTILER_API_KEY",
]);

const RUNTIME_CODE_ROOTS = ["src", "services", "packages", "scripts", "e2e"] as const;
const SKIPPED_DIRS = new Set([
  "node_modules",
  "dist",
  ".next",
  "target",
  "coverage",
  "__tests__",
  "graphify-out",
  ".git",
]);

function walkNonTestCodeFiles(relRoot: string, out: string[] = []): string[] {
  const absRoot = path.join(REPO_ROOT, relRoot);
  if (!fs.existsSync(absRoot)) return out;

  for (const entry of fs.readdirSync(absRoot, { withFileTypes: true })) {
    const full = path.join(absRoot, entry.name);
    const rel = path.relative(REPO_ROOT, full).replace(/\\/g, "/");
    if (entry.isDirectory()) {
      if (SKIPPED_DIRS.has(entry.name)) continue;
      if (rel === "src/test" || rel.startsWith("src/test/")) continue;
      walkNonTestCodeFiles(rel, out);
    } else if (entry.isFile()) {
      if (/\.test\.(ts|tsx|js|mjs)$/i.test(entry.name)) continue;
      if (/\.(ts|tsx|js|mjs|java|yml|yaml|sql|json)$/i.test(entry.name)) {
        out.push(rel);
      }
    }
  }
  return out;
}

function getTrackedFilesOrWalk(): string[] {
  const gitRes = spawnSync("git", ["ls-files", "-z"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  if (gitRes.status === 0 && gitRes.stdout) {
    return gitRes.stdout
      .split("\0")
      .map((s) => s.trim().replace(/\\/g, "/"))
      .filter(Boolean);
  }
  return RUNTIME_CODE_ROOTS.flatMap((r) => walkNonTestCodeFiles(r));
}

function isNonTestRuntimeOrConfigFile(relPath: string): boolean {
  if (
    relPath.startsWith("src/test/") ||
    relPath.includes("/__tests__/") ||
    /\.test\.(ts|tsx|js|mjs)$/i.test(relPath) ||
    relPath.endsWith("Test.java") ||
    relPath.startsWith("services/spring-platform/platform-") && relPath.includes("/src/test/")
  ) {
    return false;
  }
  if (relPath.startsWith("docs/") || relPath.endsWith(".md")) {
    return false;
  }
  return (
    relPath.startsWith("src/") ||
    relPath.startsWith("services/") ||
    relPath.startsWith("packages/") ||
    relPath.startsWith("scripts/") ||
    relPath.startsWith("e2e/") ||
    relPath.startsWith(".github/") ||
    /^docker-compose.*\.ya?ml$/i.test(relPath)
  );
}

const SECRET_LITERAL_PATTERNS: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  {
    name: "jwt-literal",
    pattern: /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\b/,
  },
  {
    name: "openai-or-sk-key",
    pattern: /\b(sk_live_|sk_test_|sk-proj-|sk-[A-Za-z0-9]{24,}|nvapi-[A-Za-z0-9_-]{20,}|sbp_[A-Za-z0-9]{20,}|sb_secret_[A-Za-z0-9_-]{12,})\b/,
  },
  {
    name: "aws-access-key",
    pattern: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    name: "pem-private-key",
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/,
  },
];

// Credentialed DB URL pointing outside loopback and outside docker-compose service hostnames
const REMOTE_CREDENTIALED_DB_URL_RE =
  /\bpostgres(?:ql)?:\/\/([^:\s/${}]+):([^@\s/${}]+)@([a-z0-9.-]+)(?::\d+)?\/[^\s"'`)]+/gi;

const SAFE_LOCAL_OR_COMPOSE_HOSTS = new Set([
  "127.0.0.1",
  "localhost",
  "::1",
  "host.docker.internal",
  "db.example.com",
  "example.com",
  "postgres",
  "core-db",
  "planner-db",
  "progress-db",
  "analytics-db",
  "settings-db",
  "exams-db",
  "social-db",
  "game-db",
  "ai-db",
  "read-api-db",
  "notifications-db",
  "event-backbone-db",
  "spring-db",
]);

describe("FP-SEC: Secret hygiene & client bundle isolation", () => {
  it("1. ensures .env*.local files are covered by .gitignore", () => {
    const gitignore = fs.readFileSync(path.join(REPO_ROOT, ".gitignore"), "utf8");
    const lines = gitignore.split(/\r?\n/).map((l) => l.trim());
    const ignoresEnv = lines.some((l) => l === ".env*" || l === ".env*.local" || l === ".env.local");
    expect(ignoresEnv).toBe(true);

    // Ensure no .env.*.local or .env.local secret file is tracked in git
    const tracked = getTrackedFilesOrWalk();
    const trackedLocalEnv = tracked.filter((f) => /^\.env(\..+)?\.local$/i.test(path.basename(f)));
    expect(trackedLocalEnv).toEqual([]);
  });

  it("2. contains no hardcoded JWT, sk-/nvapi- key, PEM private key, or remote credentialed DB URL in tracked non-test files", () => {
    const candidates = getTrackedFilesOrWalk().filter(isNonTestRuntimeOrConfigFile);
    expect(candidates.length).toBeGreaterThan(50);

    const violations: string[] = [];

    for (const relPath of candidates) {
      const fullPath = path.join(REPO_ROOT, relPath);
      if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) continue;
      let content = fs.readFileSync(fullPath, "utf8");

      // `redaction.ts` defines the regex detector for secret key prefixes (not a literal secret).
      if (relPath === "src/lib/migration/audit/redaction.ts") {
        content = content
          .split(/\r?\n/)
          .filter((line) => !/^\s*\{\s*name:\s*"secret-key-prefix",\s*pattern:\s*\/.*\/\s*\},?\s*$/.test(line))
          .join("\n");
      }

      for (const { name, pattern } of SECRET_LITERAL_PATTERNS) {
        if (pattern.test(content)) {
          violations.push(`${relPath}: matched ${name}`);
        }
      }

      for (const match of content.matchAll(REMOTE_CREDENTIALED_DB_URL_RE)) {
        const host = match[3].toLowerCase();
        if (!SAFE_LOCAL_OR_COMPOSE_HOSTS.has(host)) {
          violations.push(`${relPath}: remote credentialed DB URL host '${host}'`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("3. verifies client components ('use client') never import server-only modules or reference server secrets", () => {
    const srcFiles = walkNonTestCodeFiles("src").filter((f) => /\.(ts|tsx)$/i.test(f));
    const clientFiles = srcFiles.filter((relPath) => {
      const text = fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
      return /^\s*["']use client["']\s*;?/m.test(text);
    });
    expect(clientFiles.length).toBeGreaterThan(0);

    const forbiddenClientTokens = [
      /from\s+["']@\/lib\/env["']/,
      /from\s+["']@\/lib\/supabase\/admin["']/,
      /from\s+["']@\/lib\/api-edge\//,
      /from\s+["']server-only["']/,
      /\bSUPABASE_SERVICE_ROLE\b/,
      /\bCRON_SECRET\b/,
      /\bNVIDIA_NIM_API_KEY\b/,
      /\bCAUSAL_HIGHWATER_SECRET\b/,
      /\b[A-Z_]*SERVICE_SECRET\b/,
      /\b[A-Z_]*DATABASE_URL\b/,
    ];

    const violations: string[] = [];
    for (const relPath of clientFiles) {
      const text = fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
      for (const pat of forbiddenClientTokens) {
        if (pat.test(text)) {
          violations.push(`${relPath}: matched forbidden client token ${pat}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("4. enforces strict NEXT_PUBLIC_* allowlist (anon key, Supabase URL, site URL, MapTiler key only)", () => {
    const runtimeFiles = [
      ...walkNonTestCodeFiles("src"),
      ...walkNonTestCodeFiles("services"),
      ...walkNonTestCodeFiles("packages"),
      ...walkNonTestCodeFiles("scripts"),
    ].filter((rel) => rel !== "scripts/check-core-runtime-boundaries.ts");

    const envExamplePath = path.join(REPO_ROOT, ".env.example");
    const extraFiles: Array<{ rel: string; text: string }> = [];
    if (fs.existsSync(envExamplePath)) {
      extraFiles.push({ rel: ".env.example", text: fs.readFileSync(envExamplePath, "utf8") });
    }

    const foundUnexpected: string[] = [];

    for (const rel of runtimeFiles) {
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      for (const match of text.matchAll(/\b(NEXT_PUBLIC_[A-Z0-9_]+)\b/g)) {
        const name = match[1];
        if (!ALLOWED_NEXT_PUBLIC_VARS.has(name)) {
          foundUnexpected.push(`${rel}: ${name}`);
        }
      }
    }

    for (const { rel, text } of extraFiles) {
      for (const match of text.matchAll(/\b(NEXT_PUBLIC_[A-Z0-9_]+)\b/g)) {
        const name = match[1];
        if (!ALLOWED_NEXT_PUBLIC_VARS.has(name)) {
          foundUnexpected.push(`${rel}: ${name}`);
        }
      }
    }

    expect(foundUnexpected).toEqual([]);
  });

  it("5. validates .env.example (when present) contains no real credentials or remote DB URLs", () => {
    const envExamplePath = path.join(REPO_ROOT, ".env.example");
    if (!fs.existsSync(envExamplePath)) {
      // Untracked before FP-P commits it in FW3; test still verifies when present
      expect(fs.existsSync(envExamplePath)).toBe(false);
      return;
    }

    const text = fs.readFileSync(envExamplePath, "utf8");
    for (const { name, pattern } of SECRET_LITERAL_PATTERNS) {
      expect(pattern.test(text), `.env.example matched ${name}`).toBe(false);
    }
    for (const match of text.matchAll(REMOTE_CREDENTIALED_DB_URL_RE)) {
      const host = match[3].toLowerCase();
      expect(SAFE_LOCAL_OR_COMPOSE_HOSTS.has(host), `.env.example has remote DB host '${host}'`).toBe(true);
    }
  });

  it("6. confirms log & audit redactors strip/detect canary secrets", () => {
    const fakeJwt = "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJlMTIzNDU2";
    const fakeDbUrl = "postgresql://postgres:TopSecretPw99@db.prod.example.net:5432/postgres";
    const redactedLog = redactSensitiveData({
      authorization: `Bearer ${fakeJwt}`,
      "x-service-auth": "super-secret-caller-token",
      service_role: "service-role-secret",
      nested: { password: "pw", note: `Bearer ${fakeJwt}` },
    }) as Record<string, unknown>;

    const serialized = JSON.stringify(redactedLog);
    expect(serialized).not.toContain(fakeJwt);
    expect(serialized).not.toContain("super-secret-caller-token");
    expect(serialized).not.toContain("service-role-secret");
    expect(serialized).not.toContain('"pw"');

    const auditScan = scanForSecrets({
      token: fakeJwt,
      dsn: fakeDbUrl,
      apiKey: "sk_live_canary1234567890",
    });
    expect(auditScan.clean).toBe(false);
    expect(auditScan.sensitiveKeys.length).toBeGreaterThanOrEqual(2);
    expect(auditScan.secretValues.length).toBeGreaterThanOrEqual(2);
  });
});
