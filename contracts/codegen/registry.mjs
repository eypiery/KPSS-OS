/**
 * Canonical schema registry + coverage validation for the KPSS-OS neutral
 * contract pipeline (roadmap §M9.1).
 *
 * There is exactly ONE discovery mechanism: every `*.json` under
 * `contracts/schema/` is a canonical resource whose `$id` MUST equal
 *   BASE_URI + <path relative to contracts/schema/>
 * (forward slashes). Nothing is hand-maintained, so nothing can silently drift.
 *
 * Coverage invariant (M1): the set of discovered resources === the set of
 * resources reachable by `$ref` closure from `index.json` (the aggregate root).
 * A canonical schema that exists but is not reachable is an ORPHAN and fails
 * closed; a `$ref` to a resource that does not exist fails closed.
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..", "..");
export const SCHEMA_ROOT = path.join(REPO_ROOT, "contracts", "schema");
export const BASE_URI = "https://contracts.kpss-os.dev/schema/";
export const AGGREGATE_ID = `${BASE_URI}index.json`;
export const DRAFT_2020_12 = "https://json-schema.org/draft/2020-12/schema";

const posix = (p) => p.split(path.sep).join("/");

async function walkJson(dir) {
  const out = [];
  for (const entry of (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walkJson(abs)));
    else if (entry.isFile() && entry.name.endsWith(".json")) out.push(abs);
  }
  return out;
}

/** Every `$ref` string anywhere in a JSON value. */
function collectRefs(node, acc = []) {
  if (Array.isArray(node)) node.forEach((n) => collectRefs(n, acc));
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (k === "$ref" && typeof v === "string") acc.push(v);
      else collectRefs(v, acc);
    }
  }
  return acc;
}

/** The resource URI a `$ref` points at, or null for a same-document fragment ref. */
export function refResourceUri(ref) {
  if (ref.startsWith("#")) return null;
  const hash = ref.indexOf("#");
  return hash === -1 ? ref : ref.slice(0, hash);
}

/**
 * Discover + validate every canonical schema module. Fails closed on:
 *  - a `$id` that does not match its derived canonical URI (misplaced / unregistered);
 *  - a wrong / missing `$schema`;
 *  - a duplicate `$id`.
 */
export async function loadRegistry(schemaRoot = SCHEMA_ROOT) {
  const absPaths = await walkJson(schemaRoot);
  const byId = new Map();
  const modules = [];

  for (const abs of absPaths) {
    const relpath = posix(path.relative(schemaRoot, abs));
    const derivedId = BASE_URI + relpath;
    let doc;
    try {
      doc = JSON.parse(await fs.readFile(abs, "utf8"));
    } catch (err) {
      throw new Error(`canonical schema ${relpath} is not valid JSON: ${err.message}`);
    }
    if (doc.$schema !== DRAFT_2020_12) {
      throw new Error(`canonical schema ${relpath} has $schema ${JSON.stringify(doc.$schema)}, expected ${DRAFT_2020_12}`);
    }
    if (doc.$id !== derivedId) {
      throw new Error(
        `canonical schema ${relpath} declares $id ${JSON.stringify(doc.$id)} but its path derives ${JSON.stringify(derivedId)} — unregistered or misplaced schema`,
      );
    }
    if (byId.has(doc.$id)) {
      throw new Error(`duplicate canonical $id ${doc.$id} (${byId.get(doc.$id).relpath} and ${relpath})`);
    }
    const mod = { relpath, id: doc.$id, abs, doc, xContract: doc["x-contract"] ?? null };
    byId.set(doc.$id, mod);
    modules.push(mod);
  }

  const aggregate = byId.get(AGGREGATE_ID);
  if (!aggregate) throw new Error(`aggregate root ${AGGREGATE_ID} not found under contracts/schema/`);

  return { modules, byId, aggregate, baseUri: BASE_URI };
}

/**
 * Coverage validation (M1). Throws on any orphan schema, missing resource, or
 * foreign / unresolvable cross-resource reference.
 */
export function assertRegistryCoverage(registry) {
  const { byId, aggregate } = registry;

  // 1. every external $ref points at a registered resource + an existing $defs entry.
  for (const mod of registry.modules) {
    for (const ref of collectRefs(mod.doc)) {
      const uri = refResourceUri(ref);
      if (uri === null) {
        if (!/^#\/\$defs\/[A-Za-z][A-Za-z0-9]*$/.test(ref)) {
          throw new Error(`${mod.relpath}: unsupported same-document $ref ${JSON.stringify(ref)} (only "#/$defs/<Name>" is allowed)`);
        }
        continue;
      }
      if (!/^https:\/\//.test(ref)) {
        throw new Error(`${mod.relpath}: cross-resource $ref must be an absolute canonical URI, got ${JSON.stringify(ref)}`);
      }
      const target = byId.get(uri);
      if (!target) {
        throw new Error(`${mod.relpath}: $ref ${JSON.stringify(ref)} points at an unregistered / foreign resource ${JSON.stringify(uri)}`);
      }
      const m = ref.slice(uri.length).match(/^#\/\$defs\/([A-Za-z][A-Za-z0-9]*)$/);
      if (!m) {
        throw new Error(`${mod.relpath}: cross-resource $ref ${JSON.stringify(ref)} must use the "#/$defs/<Name>" fragment`);
      }
      if (!target.doc.$defs || !(m[1] in target.doc.$defs)) {
        throw new Error(`${mod.relpath}: $ref ${JSON.stringify(ref)} — resource ${uri} has no $defs/${m[1]}`);
      }
    }
  }

  // 2. reachability closure from the aggregate === the full discovered set.
  const reachable = new Set([aggregate.id]);
  const queue = [aggregate];
  while (queue.length) {
    const mod = queue.shift();
    for (const ref of collectRefs(mod.doc)) {
      const uri = refResourceUri(ref);
      if (!uri || reachable.has(uri)) continue;
      const next = byId.get(uri);
      if (!next) throw new Error(`aggregate closure references missing resource ${uri}`);
      reachable.add(uri);
      queue.push(next);
    }
  }

  const discovered = new Set(byId.keys());
  const orphans = [...discovered].filter((id) => !reachable.has(id));
  if (orphans.length) {
    throw new Error(
      `orphan canonical schema(s) not reachable from index.json: ${orphans.map((id) => byId.get(id).relpath).join(", ")}`,
    );
  }
  const missing = [...reachable].filter((id) => !discovered.has(id));
  if (missing.length) {
    throw new Error(`index.json reaches resource(s) that do not exist: ${missing.join(", ")}`);
  }

  return { resourceCount: discovered.size };
}
