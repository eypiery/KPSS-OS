/**
 * W10-T — the static fence of `services/ai-api/src/tools/**` (WAVE10 §4 W10-T tests; §AI18).
 *
 * The tool tree reaches owners ONLY through W10-A1's `sources/owner-http.ts`, and only from `owner-command-port.ts`. It
 * holds no database driver (`postgres`, `drizzle-orm`), no `sql` template tag, no BFF alias import (`@/`), no `fetch(`
 * and no `*_DATABASE_URL`. Every detector bites on planted text.
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOOLS_DIR = path.resolve(HERE, "../tools");

/** The banned token detectors (each names what it guards). */
const BANNED: ReadonlyArray<readonly [string, RegExp]> = [
  ["database driver `postgres`", /\bpostgres\b/i],
  ["ORM `drizzle-orm`", /drizzle-orm/],
  ["BFF alias import `@/`", /["']@\//],
  ["`sql` template tag", /\bsql\s*`/],
  ["direct `fetch(`", /\bfetch\s*\(/],
  ["a `*_DATABASE_URL` variable", /\b[A-Z0-9_]*_DATABASE_URL\b/],
];

const OWNER_HTTP_IMPORT = /from\s+["']\.\.\/sources\/owner-http\.js["']/;
const ANY_SOURCES_IMPORT = /from\s+["']\.\.\/sources\//;

function violations(file: string, source: string): string[] {
  const out: string[] = [];
  for (const [label, re] of BANNED) if (re.test(source)) out.push(`${file}: ${label}`);
  if (file !== "owner-command-port.ts" && (OWNER_HTTP_IMPORT.test(source) || ANY_SOURCES_IMPORT.test(source))) {
    out.push(`${file}: imports ../sources/ outside owner-command-port.ts`);
  }
  return out;
}

async function listTs(dir: string, prefix = ""): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await listTs(path.join(dir, entry.name), rel)));
    else if (entry.name.endsWith(".ts")) out.push(rel);
  }
  return out.sort();
}

let files: Map<string, string>;

beforeAll(async () => {
  files = new Map();
  for (const rel of await listTs(TOOLS_DIR)) files.set(rel, await readFile(path.join(TOOLS_DIR, rel), "utf8"));
});

describe("W10-T tool fence", () => {
  it("scans the real tool tree (not vacuous)", () => {
    expect([...files.keys()]).toEqual(
      expect.arrayContaining(["gateway.ts", "index.ts", "operation-identity.ts", "owner-command-port.ts", "registry.ts", "scope-guard.ts"]),
    );
  });

  it("no tool file holds a database driver, an ORM, a `sql` tag, an `@/` import, a `fetch(` or a `*_DATABASE_URL`", () => {
    const found = [...files].flatMap(([file, source]) => violations(file, source));
    expect(found).toEqual([]);
  });

  it("exactly owner-command-port.ts imports ../sources/owner-http.js", () => {
    const importers = [...files].filter(([, source]) => OWNER_HTTP_IMPORT.test(source)).map(([file]) => file);
    expect(importers).toEqual(["owner-command-port.ts"]);
  });

  it("BITE: every detector trips on planted text, and a second owner-http importer is reported", () => {
    const planted: Array<[string, string]> = [
      ["postgres", 'import postgres from "postgres";'],
      ["drizzle", 'import { eq } from "drizzle-orm";'],
      ["alias", 'import { db } from "@/db/client";'],
      ["sql", "const q = sql`SELECT 1`;"],
      ["fetch", "await fetch(url);"],
      ["env", "const url = process.env.PROGRESS_DATABASE_URL;"],
    ];
    for (const [label, text] of planted) expect(violations("gateway.ts", text), label).toHaveLength(1);
    expect(violations("gateway.ts", 'import { createOwnerHttpClient } from "../sources/owner-http.js";')).toEqual([
      "gateway.ts: imports ../sources/ outside owner-command-port.ts",
    ]);
    expect(violations("owner-command-port.ts", 'import type { OwnerHttpClient } from "../sources/owner-http.js";')).toEqual([]);
  });
});
