/**
 * KPSS-OS neutral contract pipeline — deterministic multi-language code generator
 * (roadmap §M9.1 / §M11 deliverable 1).
 *
 * Canonical source of truth: contracts/schema/**.json  (JSON Schema, Draft 2020-12)
 * This script is the ONLY writer of every generated target:
 *
 *   TypeScript  -> packages/contracts/src/generated/   (the Node-facing generated
 *                                                       target, re-exported through
 *                                                       @kpss/contracts)
 *   Java        -> contracts/generated/java/
 *   Kotlin      -> contracts/generated/kotlin/
 *   Go          -> contracts/generated/go/
 *   Manifest    -> contracts/generated/manifest.json + .../generated/manifest.ts
 *
 * Usage:
 *   node contracts/codegen/generate.mjs           # write all targets
 *   node contracts/codegen/generate.mjs --check   # generate in-memory, diff
 *                                                 # against committed output,
 *                                                 # exit 1 on drift (never writes)
 *
 * Determinism contract (roadmap §M9.1, task PART 11):
 *   - no timestamps, usernames, absolute paths, RNG or environment data in output
 *   - fixed banner, LF newlines, single trailing newline
 *   - byte-identical across repeated clean runs and across machines
 */

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

import { compile as compileTs } from "json-schema-to-typescript";
import { quicktype, InputData, JSONSchemaInput, JSONSchemaStore } from "quicktype-core";

import { REPO_ROOT, bundleSchema, readContractDescriptors, SCHEMA_MODULES } from "./bundle.mjs";

const TS_OUT_DIR = path.join(REPO_ROOT, "packages", "contracts", "src", "generated");
const NEUTRAL_OUT_DIR = path.join(REPO_ROOT, "contracts", "generated");
const ROOT_TYPE_NAME = "KpssNeutralContracts";

/** Stable, date-free banner for every generated file. */
function banner(style, extra = "") {
  const lines = [
    "AUTO-GENERATED — DO NOT EDIT.",
    "",
    "Produced by contracts/codegen/generate.mjs from the canonical JSON Schema",
    "source in contracts/schema/. Re-run `npm run contracts:generate` after any",
    "schema change; `npm run contracts:check` fails on drift.",
  ];
  if (extra) lines.push("", extra);
  if (style === "block") return ["/*", ...lines.map((l) => (l ? ` * ${l}` : " *")), " */", ""].join("\n");
  return [...lines.map((l) => (l ? `// ${l}` : "//")), ""].join("\n");
}

/** Normalise any generator output to the determinism contract. */
function normalise(text) {
  return `${text.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").replace(/\n+$/, "")}\n`;
}

function sha(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

// ---------------------------------------------------------------------------
// TypeScript target
// ---------------------------------------------------------------------------

async function generateTypeScript(bundled) {
  const body = await compileTs(structuredClone(bundled), ROOT_TYPE_NAME, {
    bannerComment: "",
    additionalProperties: false,
    declareExternallyReferenced: true,
    enableConstEnums: false,
    format: true,
    style: { singleQuote: true, semi: true, tabWidth: 2, trailingComma: "all" },
    strictIndexSignatures: true,
  });

  const contracts = [banner("line"), normalise(body).trimEnd(), ""].join("\n");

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

// ---------------------------------------------------------------------------
// Neutral (Java / Kotlin / Go) targets — proves the IDL supports a deterministic
// target for every runtime the roadmap names (Node / Spring / Go).
// ---------------------------------------------------------------------------

class InlineSchemaStore extends JSONSchemaStore {
  constructor(ref, schema) {
    super();
    this._ref = ref;
    this._schema = schema;
  }
  async fetch(address) {
    return address === this._ref ? this._schema : undefined;
  }
}

const NEUTRAL_TARGETS = [
  {
    lang: "java",
    dir: "java",
    file: "Contracts.java",
    style: "block",
    rendererOptions: {
      package: "dev.kpssos.contracts.generated",
      "just-types": "true",
      "acronym-style": "original",
      "array-type": "list",
      "datetime-provider": "java8",
    },
    indentation: "    ",
  },
  {
    lang: "kotlin",
    dir: "kotlin",
    file: "Contracts.kt",
    style: "block",
    rendererOptions: {
      package: "dev.kpssos.contracts.generated",
      "just-types": "true",
      "acronym-style": "original",
    },
    indentation: "    ",
  },
  {
    lang: "go",
    dir: "go",
    file: "contracts.go",
    style: "line",
    rendererOptions: { package: "contracts", "just-types-and-package": "true", "field-tags": "json" },
    indentation: "\t",
  },
];

async function generateNeutral(bundled) {
  const out = new Map();
  const ref = "urn:kpss:neutral-contracts";
  const schemaString = JSON.stringify(stripForQuicktype(bundled));

  for (const target of NEUTRAL_TARGETS) {
    const input = new JSONSchemaInput(new InlineSchemaStore(ref, JSON.parse(schemaString)));
    await input.addSource({ name: ROOT_TYPE_NAME, uris: [ref], schema: schemaString });
    const inputData = new InputData();
    inputData.addInput(input);

    const { lines } = await quicktype({
      inputData,
      lang: target.lang,
      rendererOptions: target.rendererOptions,
      indentation: target.indentation,
      allPropertiesOptional: false,
      inferEnums: false,
      inferDateTimes: false,
      inferUuids: false,
    });

    out.set(path.join(NEUTRAL_OUT_DIR, target.dir, target.file), normalise(`${banner(target.style)}\n${lines.join("\n")}`));
  }
  return out;
}

/**
 * quicktype is happier without keywords it does not model, and the Java/Kotlin/Go
 * models are readiness artifacts — their prose documentation lives in the
 * canonical JSON Schema, the TypeScript target, and manifest.json.
 */
function stripForQuicktype(node) {
  if (Array.isArray(node)) return node.map(stripForQuicktype);
  if (node && typeof node === "object") {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (["x-contract", "$comment", "description", "tsType", "format"].includes(k)) continue;
      out[k] = stripForQuicktype(v);
    }
    return out;
  }
  return node;
}

// ---------------------------------------------------------------------------
// Manifest target — machine-readable index of every contract + its version.
// This is where "canonical version metadata is preserved" lives.
// ---------------------------------------------------------------------------

async function generateManifest(descriptors) {
  const entries = descriptors
    .filter((d) => d.xContract)
    .map((d) => ({
      module: d.module,
      schemaId: d.schemaId,
      kind: d.xContract.kind,
      name: d.xContract.name,
      version: d.xContract.version,
      compatibility: d.xContract.compatibility ?? null,
      eventType: d.xContract.eventType ?? null,
      transport: d.xContract.transport ?? null,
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
    "  readonly eventType: string | null;",
    "  readonly transport: string | null;",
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

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

export async function generateAll() {
  const bundled = await bundleSchema();
  const descriptors = await readContractDescriptors();
  const files = new Map();
  for (const [k, v] of await generateManifest(descriptors)) files.set(k, v);
  for (const [k, v] of await generateTypeScript(bundled)) files.set(k, v);
  for (const [k, v] of await generateNeutral(bundled)) files.set(k, v);
  return files;
}

export { REPO_ROOT, TS_OUT_DIR, NEUTRAL_OUT_DIR, normalise };

async function writeFiles(files) {
  for (const [absPath, content] of files) {
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, content, "utf8");
    process.stdout.write(`  wrote ${rel(absPath)}  (sha256 ${sha(content).slice(0, 12)})\n`);
  }
}

async function checkFiles(files) {
  const drift = [];
  for (const [absPath, expected] of files) {
    let actual = null;
    try {
      actual = normalise(await fs.readFile(absPath, "utf8"));
    } catch {
      /* missing */
    }
    if (actual === null) drift.push(`  MISSING  ${rel(absPath)}`);
    else if (actual !== expected)
      drift.push(`  STALE    ${rel(absPath)}  (committed ${sha(actual).slice(0, 12)} != generated ${sha(expected).slice(0, 12)})`);
    else process.stdout.write(`  ok       ${rel(absPath)}\n`);
  }
  return drift;
}

function rel(absPath) {
  return path.relative(REPO_ROOT, absPath).replace(/\\/g, "/");
}

async function main() {
  const check = process.argv.includes("--check");
  process.stdout.write(`contracts:${check ? "check" : "generate"} — source: contracts/schema/ (${SCHEMA_MODULES.length} modules)\n`);

  const files = await generateAll();

  if (check) {
    const drift = await checkFiles(files);
    if (drift.length > 0) {
      process.stderr.write(`\nGENERATED CONTRACT OUTPUT IS STALE:\n${drift.join("\n")}\n\nRun \`npm run contracts:generate\` and commit the result.\n`);
      process.exit(1);
    }
    process.stdout.write("\nAll generated contract targets are up to date.\n");
    return;
  }

  await writeFiles(files);
  process.stdout.write("\nGenerated all contract targets. Review the diff before committing.\n");
}

const runAsCli = /[/\\]generate\.mjs$/.test(process.argv[1] ?? "");
if (runAsCli) {
  main().catch((err) => {
    process.stderr.write(`\ncontracts codegen failed:\n${err?.stack ?? err}\n`);
    process.exit(1);
  });
}
