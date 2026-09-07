/**
 * Standards-compliant resource-graph resolution for the KPSS-OS neutral contract
 * pipeline (roadmap §M9.1, Codex H1 remediation).
 *
 * Loads EVERY registered canonical schema resource into an ajv 2020-12 instance
 * BY ITS CANONICAL $id and compiles the aggregate — proving the modular graph
 * resolves under plain Draft 2020-12 URI semantics, with NO custom bundler and
 * NO network. Also exposes per-definition validators for conformance tests.
 */

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

import { AGGREGATE_ID, loadRegistry, assertRegistryCoverage } from "./registry.mjs";

/**
 * @returns {Promise<{
 *   ajv: import("ajv").default,
 *   registry: Awaited<ReturnType<typeof loadRegistry>>,
 *   validateAggregate: import("ajv").ValidateFunction,
 *   def: (resourceRelPath: string, name: string) => import("ajv").ValidateFunction,
 * }>}
 */
export async function resolveGraph({ validateCoverage = true } = {}) {
  const registry = await loadRegistry();
  if (validateCoverage) assertRegistryCoverage(registry);

  const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: true });
  addFormats(ajv);

  // Register every resource by its own canonical $id (standard URI resolution).
  for (const mod of registry.modules) ajv.addSchema(mod.doc, mod.id);

  const validateAggregate = ajv.compile(registry.byId.get(AGGREGATE_ID).doc);

  const def = (resourceRelPath, name) => {
    const uri = `${registry.baseUri}${resourceRelPath}#/$defs/${name}`;
    const v = ajv.getSchema(uri);
    if (!v) throw new Error(`no compiled schema for ${uri}`);
    return v;
  };

  return { ajv, registry, validateAggregate, def };
}
