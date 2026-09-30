/**
 * KPSS-OS neutral contract pipeline — deterministic multi-language code generator
 * (roadmap §M9.1 / §M11 deliverable 1).
 *
 * Canonical source of truth: contracts/schema/**.json  (JSON Schema, Draft 2020-12)
 * This script is the ONLY writer of every generated target:
 *
 *   TypeScript  -> packages/contracts/src/generated/   (json-schema-to-typescript)
 *   Java        -> contracts/generated/java/dev/kpssos/contracts/generated/
 *   Kotlin      -> contracts/generated/kotlin/Contracts.kt
 *   Go          -> contracts/generated/go/contracts.go
 *   Manifest    -> contracts/generated/manifest.json + packages/.../generated/manifest.ts
 *
 * Usage:
 *   node contracts/codegen/generate.mjs           # clean + rebuild every target
 *   node contracts/codegen/generate.mjs --check   # verify committed output:
 *                                                 #   - present + current (no stale)
 *                                                 #   - no orphan generated file
 *                                                 # exit 1 on drift, ZERO writes
 *
 * Determinism (Codex PART 14): fixed banner, LF newlines, single trailing
 * newline, no timestamps / usernames / absolute paths / RNG / env data.
 */

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

import { compile as compileTs } from "json-schema-to-typescript";

import { bundleSchema, readContractDescriptors, REPO_ROOT } from "./bundle.mjs";
import { buildIR } from "./ir.mjs";
import { emitNeutralTargets } from "./emit.mjs";

const TS_OUT_REL = "packages/contracts/src/generated";
const NEUTRAL_OUT_REL = "contracts/generated";
const TS_OUT_DIR = path.join(REPO_ROOT, TS_OUT_REL);
const NEUTRAL_OUT_DIR = path.join(REPO_ROOT, NEUTRAL_OUT_REL);
const ROOT_TYPE_NAME = "KpssNeutralContracts";

/**
 * Directories whose entire contents are generator-owned (cleaned + rebuilt),
 * plus single generator-owned files elsewhere. Everything under a managed dir
 * that is not in the expected set is an ORPHAN (Codex M1). Relative to repo root.
 */
export const MANAGED_DIRS_REL = [
  TS_OUT_REL,
  `${NEUTRAL_OUT_REL}/java`,
  `${NEUTRAL_OUT_REL}/kotlin`,
  `${NEUTRAL_OUT_REL}/go`,
];
export const MANAGED_FILES_REL = [`${NEUTRAL_OUT_REL}/manifest.json`];

function banner(style, extra = "") {
  const lines = [
    "AUTO-GENERATED — DO NOT EDIT.",
    "",
    "Produced by contracts/codegen/generate.mjs from the canonical JSON Schema",
    "source in contracts/schema/. Re-run `npm run contracts:generate` after any",
    "schema change; `npm run contracts:check` fails on drift or orphan output.",
  ];
  if (extra) lines.push("", extra);
  if (style === "block") return ["/*", ...lines.map((l) => (l ? ` * ${l}` : " *")), " */"].join("\n");
  return lines.map((l) => (l ? `// ${l}` : "//")).join("\n");
}

function normalise(text) {
  return `${text.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").replace(/\n+$/, "")}\n`;
}
const sha = (t) => createHash("sha256").update(t, "utf8").digest("hex");
const rel = (p) => path.relative(REPO_ROOT, p).replace(/\\/g, "/");

// ---------------------------------------------------------------------------
// targets
// ---------------------------------------------------------------------------

/**
 * EXACT-EMPTY objects. A `$defs` object that the schema EXPLICITLY closes (`additionalProperties: false`) and that
 * declares no property at all is an exact-empty contract object — e.g. an authenticated-context query request whose
 * security invariant forbids any client-controlled selector. In TypeScript `interface X {}` accepts ANY object, so such
 * a type is emitted as `Record<string, never>`: `{}` compiles, every extra property does not.
 *
 * Deliberately narrow. Repository schemas are open by default (tolerant reader, contracts/VERSIONING.md), so this keys
 * off the explicit standard keyword and touches nothing else. Java / Kotlin / Go need no equivalent: a fieldless object
 * is already a fieldless class / struct there, and the IR ignores `additionalProperties`.
 */
function markExactEmptyObjects(bundled) {
  for (const def of Object.values(bundled.$defs ?? {})) {
    if (def && def.type === "object" && def.additionalProperties === false && Object.keys(def.properties ?? {}).length === 0) {
      def.tsType = "Record<string, never>";
    }
  }
  return bundled;
}

async function generateTypeScript(bundled) {
  const body = await compileTs(markExactEmptyObjects(structuredClone(bundled)), ROOT_TYPE_NAME, {
    bannerComment: "",
    additionalProperties: false,
    declareExternallyReferenced: true,
    enableConstEnums: false,
    format: true,
    style: { singleQuote: true, semi: true, tabWidth: 2, trailingComma: "all" },
    strictIndexSignatures: true,
  });

  const contracts = `${banner("line")}\n\n${normalise(body).trimEnd()}\n`;
  const barrel = [
    banner("line"),
    "",
    "// Every cross-runtime contract type, generated from contracts/schema/.",
    '// Import via `@kpss/contracts/generated` or `import { generated } from "@kpss/contracts"`.',
    "",
    'export * from "./contracts.js";',
    'export { NEUTRAL_CONTRACT_MANIFEST } from "./manifest.js";',
    'export type { NeutralContractManifestEntry } from "./manifest.js";',
    "",
  ].join("\n");

  return new Map([
    [path.join(TS_OUT_DIR, "contracts.ts"), normalise(contracts)],
    [path.join(TS_OUT_DIR, "index.ts"), normalise(barrel)],
  ]);
}

function generateNeutral(ir) {
  // The `KpssNeutralContracts` aggregate is a TS-only generation vehicle (j2ts
  // root type); the Java/Kotlin/Go targets emit only the real contract types.
  const out = new Map();
  for (const [rel_, body] of emitNeutralTargets(ir, { block: banner("block"), line: banner("line") })) {
    out.set(path.join(NEUTRAL_OUT_DIR, rel_), normalise(body));
  }
  return out;
}

function generateManifest(descriptors) {
  const entries = descriptors
    .filter((d) => d.xContract)
    .map((d) => ({
      module: d.module,
      schemaId: d.schemaId,
      kind: d.xContract.kind,
      name: d.xContract.name,
      version: d.xContract.version,
      compatibility: d.xContract.compatibility ?? null,
      milestone: d.xContract.milestone ?? null,
      eventType: d.xContract.eventType ?? null,
      envelopeMajor: d.xContract.envelopeMajor ?? null,
      enrichedType: d.xContract.enrichedType ?? null,
      transport: d.xContract.transport ?? null,
      retrySafety: d.xContract.retrySafety ?? null,
      legacyTypes: d.xContract.legacyTypes ?? (d.xContract.legacyType ? [d.xContract.legacyType] : []),
      defs: d.defs,
    }));

  const json = `${JSON.stringify({ pipeline: "kpss-neutral-contracts", contractCount: entries.length, contracts: entries }, null, 2)}\n`;
  const ts = [
    banner("line"),
    "",
    "export interface NeutralContractManifestEntry {",
    "  readonly module: string;",
    "  readonly schemaId: string;",
    '  readonly kind: "event-envelope" | "event" | "command" | "query" | "shared";',
    "  readonly name: string;",
    "  readonly version: number;",
    "  readonly compatibility: string | null;",
    "  readonly milestone: string | null;",
    "  readonly eventType: string | null;",
    "  readonly envelopeMajor: number | null;",
    "  readonly enrichedType: string | null;",
    "  readonly transport: string | null;",
    "  readonly retrySafety: string | null;",
    "  readonly legacyTypes: readonly string[];",
    "  readonly defs: readonly string[];",
    "}",
    "",
    `export const NEUTRAL_CONTRACT_MANIFEST: readonly NeutralContractManifestEntry[] = ${JSON.stringify(entries, null, 2)} as const;`,
    "",
  ].join("\n");

  return new Map([
    [path.join(NEUTRAL_OUT_DIR, "manifest.json"), normalise(json)],
    [path.join(TS_OUT_DIR, "manifest.ts"), normalise(ts)],
  ]);
}

export async function generateAll(schemaRoot) {
  const bundled = await bundleSchema(schemaRoot);
  const ir = buildIR(bundled);
  const descriptors = await readContractDescriptors(schemaRoot);

  const files = new Map();
  for (const [k, v] of generateManifest(descriptors)) files.set(k, v);
  for (const [k, v] of await generateTypeScript(bundled)) files.set(k, v);
  for (const [k, v] of generateNeutral(ir)) files.set(k, v);
  return files;
}

/** Same output, keyed by repo-root-relative posix path (for isolated audits). */
export async function generateRelative(schemaRoot) {
  const out = new Map();
  for (const [abs, content] of await generateAll(schemaRoot)) out.set(rel(abs), content);
  return out;
}

/**
 * Pure audit — no writes. Given the expected {relPath -> content} map and a base
 * directory, reports missing / stale / orphan generated files.
 */
export async function auditGenerated(expected, baseDir = REPO_ROOT) {
  const problems = [];
  const expectedAbs = new Set([...expected.keys()].map((r) => path.resolve(baseDir, r)));

  for (const [r, want] of expected) {
    const abs = path.resolve(baseDir, r);
    let got = null;
    try {
      got = normalise(await fs.readFile(abs, "utf8"));
    } catch {
      /* missing */
    }
    if (got === null) problems.push(`MISSING  ${r}`);
    else if (got !== want) problems.push(`STALE    ${r}  (${sha(got).slice(0, 12)} != ${sha(want).slice(0, 12)})`);
  }

  for (const dirRel of MANAGED_DIRS_REL) {
    for (const abs of await listFilesUnder(path.join(baseDir, dirRel))) {
      if (!expectedAbs.has(path.resolve(abs))) problems.push(`ORPHAN   ${path.relative(baseDir, abs).replace(/\\/g, "/")}`);
    }
  }
  for (const fileRel of MANAGED_FILES_REL) {
    const abs = path.join(baseDir, fileRel);
    try {
      await fs.access(abs);
      if (!expectedAbs.has(path.resolve(abs))) problems.push(`ORPHAN   ${fileRel}`);
    } catch {
      /* absent — handled by the MISSING pass */
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------
// orchestration
// ---------------------------------------------------------------------------

async function listFilesUnder(dir) {
  const out = [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listFilesUnder(abs)));
    else if (e.isFile()) out.push(abs);
  }
  return out;
}

async function writeFiles(files) {
  // clean managed dirs, then write — guarantees orphan-free output.
  for (const dirRel of MANAGED_DIRS_REL) await fs.rm(path.join(REPO_ROOT, dirRel), { recursive: true, force: true });
  for (const [absPath, content] of files) {
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, content, "utf8");
    process.stdout.write(`  wrote ${rel(absPath)}  (sha256 ${sha(content).slice(0, 12)})\n`);
  }
}

async function main() {
  const check = process.argv.includes("--check");
  process.stdout.write(`contracts:${check ? "check" : "generate"} — source: contracts/schema/\n`);

  if (check) {
    const problems = await auditGenerated(await generateRelative());
    for (const p of problems.length ? [] : ["all present, current, and orphan-free"]) process.stdout.write(`  ${p}\n`);
    if (problems.length) {
      process.stderr.write(`\nGENERATED CONTRACT OUTPUT IS NOT IN SYNC:\n  ${problems.join("\n  ")}\n\nRun \`npm run contracts:generate\` and commit the result.\n`);
      process.exit(1);
    }
    process.stdout.write("\nAll generated contract targets are present, current, and orphan-free.\n");
    return;
  }

  await writeFiles(await generateAll());
  process.stdout.write("\nGenerated all contract targets. Review the diff before committing.\n");
}

const runAsCli = /[/\\]generate\.mjs$/.test(process.argv[1] ?? "");
if (runAsCli) {
  main().catch((err) => {
    process.stderr.write(`\ncontracts codegen failed:\n${err?.stack ?? err}\n`);
    process.exit(1);
  });
}

export { REPO_ROOT, TS_OUT_DIR, NEUTRAL_OUT_DIR, normalise };
