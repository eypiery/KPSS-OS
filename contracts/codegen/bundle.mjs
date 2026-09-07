/**
 * Deterministic schema bundler for the KPSS-OS neutral contract pipeline.
 *
 * NOT an IDL compiler — it only merges the modular canonical JSON Schema files
 * under contracts/schema/ into ONE self-contained Draft 2020-12 document whose
 * every reference is a local `#/$defs/<Name>` pointer. Downstream language
 * generators (json-schema-to-typescript, quicktype-core) run against that single
 * document, which is why they emit ONE clean named type per contract instead of
 * duplicated inline shapes.
 *
 * Determinism: the file list and $defs merge order are fixed here; ref rewriting
 * is a pure string transform; no timestamps / paths / env data enter the output.
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..", "..");
export const SCHEMA_ROOT = path.join(REPO_ROOT, "contracts", "schema");

/**
 * Canonical module list — ORDER IS PART OF THE DETERMINISM CONTRACT.
 * shared primitives first, then shared aggregates, then events/commands/queries.
 */
export const SCHEMA_MODULES = [
  "shared/scalars.v1.json",
  "shared/event-envelope.v1.json",
  "shared/sr-item.v1.json",
  "events/study-session-completed.v1.json",
  "commands/progress.submit-sr-review.v1.json",
  "queries/progress.get-due-reviews-summary.v1.json",
];

export const AGGREGATE_INDEX = "index.json";

const REF_PREFIX_RE = /^.*#\/\$defs\//;

/**
 * Pure `string`-alias primitives that must NOT become their own generated type —
 * the hand-written @kpss/contracts surface has no `Uuid` / `IsoDate` alias, so
 * inlining them keeps generated `eventId: string` structurally identical to the
 * legacy type. Enum defs (SrRefType, SrStep, …) are deliberately NOT inlined:
 * the legacy surface DOES name those.
 */
const INLINE_DEFS = new Set(["Uuid", "IsoDateTime", "IsoDate", "ContractVersion"]);

/** Bare def name from a `#/$defs/Name` (or `<path>#/$defs/Name`) pointer. */
function refName(ref) {
  return ref.replace(REF_PREFIX_RE, "");
}

/**
 * Rewrite refs to local `#/$defs/Name`, and inline the INLINE_DEFS primitives
 * (merging any sibling keywords such as `description` over the target — the
 * call-site wording wins).
 */
function makeRewriter(defSources) {
  const inlined = new Map();
  for (const name of INLINE_DEFS) {
    if (defSources[name]) inlined.set(name, defSources[name]);
  }

  function rewrite(node) {
    if (Array.isArray(node)) return node.map(rewrite);
    if (node && typeof node === "object") {
      if (typeof node.$ref === "string") {
        if (!REF_PREFIX_RE.test(node.$ref)) {
          throw new Error(`Unsupported $ref shape (expected '<path>#/$defs/<Name>'): ${node.$ref}`);
        }
        const name = refName(node.$ref);
        if (inlined.has(name)) {
          const { $ref, ...siblings } = node;
          const target = structuredClone(inlined.get(name));
          delete target.title;
          return { ...target, ...siblings };
        }
        const { $ref, ...siblings } = node;
        return { $ref: `#/$defs/${name}`, ...siblings };
      }
      const out = {};
      for (const [key, value] of Object.entries(node)) out[key] = rewrite(value);
      return out;
    }
    return node;
  }
  return rewrite;
}

async function readJson(absPath) {
  return JSON.parse(await fs.readFile(absPath, "utf8"));
}

/** The x-contract descriptor of every module, in module order (for the manifest). */
export async function readContractDescriptors() {
  const descriptors = [];
  for (const rel of SCHEMA_MODULES) {
    const doc = await readJson(path.join(SCHEMA_ROOT, rel));
    descriptors.push({
      module: rel.replace(/\\/g, "/"),
      schemaId: doc.$id,
      defs: Object.keys(doc.$defs ?? {}).sort(),
      xContract: doc["x-contract"] ?? null,
    });
  }
  return descriptors;
}

/**
 * Produce the single bundled schema. Pure function of the on-disk canonical
 * source — same input bytes -> same output object.
 */
export async function bundleSchema() {
  // Pass 1 — collect every raw def so the rewriter can inline primitives.
  const rawDefs = {};
  for (const rel of SCHEMA_MODULES) {
    const doc = await readJson(path.join(SCHEMA_ROOT, rel));
    for (const [name, schema] of Object.entries(doc.$defs ?? {})) {
      if (Object.prototype.hasOwnProperty.call(rawDefs, name)) {
        throw new Error(`Duplicate $defs name '${name}' (second occurrence in ${rel})`);
      }
      rawDefs[name] = schema;
    }
  }

  const rewrite = makeRewriter(rawDefs);

  // Pass 2 — rewrite refs, drop the now-inlined primitives from $defs.
  const mergedDefs = {};
  for (const [name, schema] of Object.entries(rawDefs)) {
    if (INLINE_DEFS.has(name)) continue;
    mergedDefs[name] = rewrite(schema);
  }

  const index = await readJson(path.join(SCHEMA_ROOT, AGGREGATE_INDEX));

  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: index.$id,
    title: index.title,
    description: index.description,
    type: "object",
    properties: rewrite(index.properties),
    required: index.required,
    $defs: mergedDefs,
  };
}
