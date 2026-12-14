/**
 * Hardened schema bundler for the KPSS-OS neutral contract pipeline (roadmap §M9.1).
 *
 * NOT an IDL compiler and NOT a second semantic source of truth. It merges the
 * registered canonical JSON Schema resources (see registry.mjs) into ONE
 * self-contained Draft 2020-12 document whose every reference is a local
 * `#/$defs/<Name>` pointer, so downstream generators emit one clean named type
 * per contract.
 *
 * Fail-closed guarantees (Codex H1 / M1):
 *   A. only registered canonical resources resolve;
 *   B. a foreign / unregistered resource URI -> throw;
 *   C. an unknown local resource -> throw (registry rejects it earlier);
 *   D. an unknown $defs name -> throw;
 *   E. a duplicate $defs name across resources -> throw;
 *   F. `$ref` siblings keep Draft-2020-12 conjunctive semantics — siblings are
 *      preserved verbatim on the rewritten `{ "$ref": "#/$defs/X", ... }` node,
 *      never merged into or allowed to override the referenced target.
 */

import { assertRegistryCoverage, loadRegistry, refResourceUri } from "./registry.mjs";

export { REPO_ROOT, SCHEMA_ROOT, BASE_URI, AGGREGATE_ID } from "./registry.mjs";

/** Ordered list of canonical modules (shared → events → commands → queries → index). */
export const MODULE_ORDER = [
  "shared/scalars.v1.json",
  "shared/event-envelope.v1.json",
  "shared/sr-item.v1.json",
  "shared/account-standing.v1.json",
  "shared/exam-catalog.v1.json",
  "shared/curriculum.v1.json",
  "shared/preparation.v1.json",
  "shared/knowledge-engine.v1.json",
  "events/study-session-completed.v1.json",
  "events/study-session-completed.v2.json",
  "events/study-session-changed.v1.json",
  "events/planner-day-changed.v1.json",
  "events/assessment-exam-changed.v1.json",
  "events/review-item-changed.v1.json",
  "events/insight-changed.v1.json",
  "events/account-registered.v1.json",
  "events/account-status-changed.v1.json",
  "events/account-deletion-requested.v1.json",
  "events/account-deletion-cancelled.v1.json",
  "events/account-restrictions-changed.v1.json",
  "events/exam-version-published.v1.json",
  "events/curriculum-version-published.v1.json",
  "events/preparation-created.v1.json",
  "events/knowledge-engine-legacy-mutation-recorded.v1.json",
  "events/knowledge-engine-content-version-published.v1.json",
  "events/question-bank-question-version-published.v1.json",
  // W11-C (WAVE11_EXECUTION_BRIEF §4): the Game Core completion fact and the Notifications request fact (platform_event_backbone).
  "events/game-session-completed.v1.json",
  "events/notification-created.v1.json",
  // W7-C (WAVE7_EXECUTION_BRIEF §4): the T19/T22 legacy value types and the five Progress Learning facts on the one
  // per-learner `learner_learning_facts` stream (domain_outbox -> platform_event_backbone, relay off by default).
  "shared/learning-legacy-values.v1.json",
  "events/topic-progress-changed.v1.json",
  "events/wrong-answer-changed.v1.json",
  "events/sr-review-recorded.v1.json",
  "events/study-session-state-changed.v1.json",
  "events/sr-item-state-changed.v1.json",
  // W8-C (WAVE8_EXECUTION_BRIEF §4): the two full-row Planner facts on the one per-learner `learner_planner_facts` stream
  // (planner-api domain_outbox -> platform_event_backbone, relay off by default; W8-P producer, W8-F shadow consumer).
  "events/planner-program-day-state-changed.v1.json",
  "events/planner-task-state-changed.v1.json",
  // W9-C (WAVE9_EXECUTION_BRIEF §4): the graded-attempt fact of the Spring Assessment context (assessment platform_outbox,
  // relay off; W9-E producer, no consumer in Wave 9 — D-W9-3).
  "events/assessment-attempt-completed.v1.json",
  // W10-C (WAVE10_EXECUTION_BRIEF §4): the ai-api tool gateway's owner-Command invocation document (no transport bound).
  "shared/ai-tool-invocation.v1.json",
  "shared/question-delivery.v1.json",
  // W6-C (WAVE6_EXECUTION_BRIEF §4): the KE delivery projection bodies + the content-api generation store.
  "shared/knowledge-engine-delivery.v1.json",
  "shared/content-delivery.v1.json",
  // W9-C: the Exam Catalog scoring policy (W9-K) and the Assessment learner views + attempt request bodies (W9-E / W9-P).
  "shared/exam-scoring-policy.v1.json",
  "shared/assessment.v1.json",
  // W12-C (WAVE12_EXECUTION_BRIEF §4): the union-free Go WebSocket active-session protocol and Class-C checkpoint.
  "shared/realtime-game-protocol.v1.json",
  "commands/progress.submit-sr-review.v1.json",
  "commands/account.request-deletion.v1.json",
  "commands/account.suspend.v1.json",
  "commands/account.reactivate.v1.json",
  "commands/exam-catalog.publish-exam-version.v1.json",
  "commands/curriculum.publish-curriculum-version.v1.json",
  "commands/preparation.create-preparation.v1.json",
  "commands/question-bank.create-question.v1.json",
  "commands/question-bank.revise-question.v1.json",
  "commands/question-bank.submit-question-for-review.v1.json",
  "commands/question-bank.review-question.v1.json",
  "commands/question-bank.publish-question.v1.json",
  // W11-C: the transactional, idempotent FinalizeGameSession command (internal route off by default; W11-G).
  "commands/game-core.finalize-session.v1.json",
  // W12-C: the idempotent Game Core session-reserve command for realtime-owned sessions (internal route off by default; W12-G).
  "commands/game-core.reserve-realtime-session.v1.json",
  "queries/progress.get-due-reviews-summary.v1.json",
  "queries/progress.get-study-session-snapshot.v1.json",
  "queries/planner.get-day-snapshot.v1.json",
  // W8-C: the combined Planner baseline page (internal GET, caller platform-planner only; W8-B).
  "queries/planner.get-planner-baseline.v1.json",
  "queries/assessment.get-exam-snapshot.v1.json",
  // W9-C: the exams-api historical results baseline page (internal GET, caller platform-assessment only; W9-B).
  "queries/assessment.get-historical-results-baseline.v1.json",
  "queries/progress.get-review-item-snapshot.v1.json",
  // W7-C: the combined Learning baseline page (internal GET, caller platform-learning only; W7-B).
  "queries/progress.get-learning-baseline.v1.json",
  "queries/analytics.get-insight-snapshot.v1.json",
  "queries/exam-catalog.get-exam-version.v1.json",
  "queries/curriculum.get-curriculum-version.v1.json",
  "queries/preparation.get-preparation.v1.json",
  "queries/preparation.get-selected-preparation.v1.json",
  "queries/preparation.get-migrated-baseline-preparation.v1.json",
  "queries/account.get-materialization-eligibility.v1.json",
  "queries/read-api.get-learner-home.v1.json",
  // W10-C: the AI Learner-Context read model (read-api internal GET, caller ai-api only, off by default; W10-P).
  "queries/read-api.get-ai-learner-context.v1.json",
  "queries/migration.get-legacy-learner-state-evidence.v1.json",
  "queries/knowledge-engine.get-authoring-snapshot.v1.json",
  "queries/knowledge-engine.get-concept-usability.v1.json",
  // W6-C: the two owner-fetch body reads (internal GET, off by default; W6-S / W6-T).
  "queries/knowledge-engine.get-content-version-delivery.v1.json",
  "queries/question-bank.get-learner-question-artifact.v1.json",
];

/**
 * Pure `string`-alias primitives that are inlined at every use site rather than
 * emitted as their own generated type — the hand-written @kpss/contracts surface
 * has no `Uuid` / `IsoDate` alias, so inlining keeps generated `eventId: string`
 * structurally identical to the legacy type. Enum / object defs are NEVER inlined.
 */
const INLINE_DEFS = new Set([
  "Uuid",
  "IsoDateTime",
  "IsoDate",
  "ContractVersion",
  "LineageId",
  "LegacyCompatibleCorrelationId",
  "W3CTraceparent",
  "Tracestate",
  // A pure bounded-string wire domain (curriculum key) used by the v2 study
  // session payload — inlined so every runtime renders `subjectId: string` /
  // `topicId: string`, structurally identical to the legacy Node surface.
  "StudySessionCurriculumKeyV2",
  // W7-C (WAVE7_EXECUTION_BRIEF T22): the lossless legacy value domains of the Wave 7 Learning facts and baseline —
  // pure bounded string / integer leaves, inlined so every runtime renders the plain primitive (`string` / `number` /
  // `long`) at each column, exactly like the curriculum key above.
  "LegacyCode24",
  "LegacyKey128",
  "LegacySmallint",
  "LegacyDate",
  "LegacyTimestamp",
]);

/** Keywords that only annotate (never constrain) — safe to carry as `$ref` siblings. */
const ANNOTATION_KEYS = new Set([
  "description",
  "title",
  "$comment",
  "deprecated",
  "examples",
  "default",
  "readOnly",
  "writeOnly",
]);

/** A def is inlineable only if it is a genuine primitive leaf (no refs/among). */
function isPrimitiveLeaf(schema) {
  if (!schema || typeof schema !== "object") return false;
  if (schema.$ref || schema.$defs || schema.allOf || schema.anyOf || schema.oneOf) return false;
  if (schema.properties || schema.items || schema.enum || schema.const) return false;
  return typeof schema.type === "string";
}

function orderedModules(registry) {
  const byRel = new Map(registry.modules.map((m) => [m.relpath, m]));
  const ordered = [];
  for (const rel of MODULE_ORDER) {
    const m = byRel.get(rel);
    if (!m) throw new Error(`expected canonical module ${rel} is missing`);
    ordered.push(m);
    byRel.delete(rel);
  }
  byRel.delete("index.json");
  if (byRel.size) {
    throw new Error(`canonical module(s) not in MODULE_ORDER (update bundle.mjs): ${[...byRel.keys()].join(", ")}`);
  }
  return ordered;
}

/**
 * Resolve a `$ref` string. Returns either `{ local: "#/$defs/Name" }` for a
 * kept named type, or `{ inline: <primitive schema> }` for an inlined scalar.
 * Fails closed on anything that is not a registered-resource / local
 * `#/$defs/<Name>` reference.
 */
function resolveRef(ref, ctx) {
  const uri = refResourceUri(ref);
  let name;
  if (uri === null) {
    const m = ref.match(/^#\/\$defs\/([A-Za-z][A-Za-z0-9]*)$/);
    if (!m) throw new Error(`${ctx}: unsupported same-document $ref ${JSON.stringify(ref)}`);
    name = m[1];
    if (!ctx.defNames.has(name) && !INLINE_DEFS.has(name)) {
      throw new Error(`${ctx}: $ref ${JSON.stringify(ref)} — no such definition`);
    }
  } else {
    if (!/^https:\/\//.test(ref)) {
      throw new Error(`${ctx}: cross-resource $ref must be an absolute canonical URI, got ${JSON.stringify(ref)}`);
    }
    if (!ctx.registry.byId.has(uri)) {
      throw new Error(`${ctx}: FOREIGN / unregistered resource in $ref ${JSON.stringify(ref)}`);
    }
    const target = ctx.registry.byId.get(uri);
    const m = ref.slice(uri.length).match(/^#\/\$defs\/([A-Za-z][A-Za-z0-9]*)$/);
    if (!m) throw new Error(`${ctx}: cross-resource $ref ${JSON.stringify(ref)} must use "#/$defs/<Name>"`);
    name = m[1];
    if (!target.doc.$defs || !(name in target.doc.$defs)) {
      throw new Error(`${ctx}: $ref ${JSON.stringify(ref)} — resource ${uri} has no $defs/${name}`);
    }
    if (ctx.defOwner.get(name) !== uri) {
      throw new Error(`${ctx}: $ref ${JSON.stringify(ref)} resolves to ${name}, owned by ${ctx.defOwner.get(name) ?? "(none)"} not ${uri}`);
    }
  }

  if (ctx.inlineDefs.has(name)) return { inline: structuredClone(ctx.rawDefs[name]) };
  return { local: `#/$defs/${name}` };
}

function rewriteNode(node, ctx) {
  if (Array.isArray(node)) return node.map((n) => rewriteNode(n, ctx));
  if (node && typeof node === "object") {
    if (typeof node.$ref === "string") {
      const { $ref, ...siblings } = node;
      const resolved = resolveRef($ref, ctx);
      const rewrittenSiblings = rewriteNode(siblings, ctx);
      if (resolved.inline) {
        // F — an inlined scalar may only carry ANNOTATION siblings; a constraining
        // sibling would silently change meaning, so fail closed.
        const bad = Object.keys(rewrittenSiblings).filter((k) => !ANNOTATION_KEYS.has(k));
        if (bad.length) {
          throw new Error(`${ctx}: inlined $ref ${JSON.stringify($ref)} has non-annotation sibling(s) ${bad.join(", ")}`);
        }
        const prim = { ...resolved.inline };
        delete prim.title; // avoid naming the inlined primitive as its own type
        return { ...prim, ...rewrittenSiblings };
      }
      // F — kept refs preserve siblings verbatim (2020-12 conjunction), NEVER merged.
      return { $ref: resolved.local, ...rewrittenSiblings };
    }
    const out = {};
    for (const [k, v] of Object.entries(node)) out[k] = rewriteNode(v, ctx);
    return out;
  }
  return node;
}

/**
 * Produce the single bundled schema. Pure function of the registered canonical
 * source — identical input bytes -> identical output object.
 */
export async function bundleSchema(schemaRoot) {
  const registry = await loadRegistry(schemaRoot);
  assertRegistryCoverage(registry);
  return bundleRegistry(registry);
}

/** Bundle an already-loaded (+ coverage-checked) registry — the pure core. */
export function bundleRegistry(registry) {
  const modules = orderedModules(registry);

  // E — merge $defs, fail closed on a duplicate name across resources.
  const rawDefs = {};
  const defOwner = new Map();
  for (const mod of modules) {
    for (const [name, schema] of Object.entries(mod.doc.$defs ?? {})) {
      if (name in rawDefs) {
        throw new Error(`duplicate $defs name ${JSON.stringify(name)} (${defOwner.get(name)} and ${mod.id})`);
      }
      rawDefs[name] = schema;
      defOwner.set(name, mod.id);
    }
  }

  const inlineDefs = new Set();
  for (const name of INLINE_DEFS) {
    if (name in rawDefs) {
      if (!isPrimitiveLeaf(rawDefs[name])) {
        throw new Error(`$defs/${name} is on the inline allowlist but is not a primitive leaf`);
      }
      inlineDefs.add(name);
    }
  }
  const defNames = new Set(Object.keys(rawDefs).filter((n) => !inlineDefs.has(n)));

  const ctx = { registry, defOwner, defNames, inlineDefs, rawDefs, toString: () => ctx._where ?? "bundle" };
  const $defs = {};
  for (const [name, schema] of Object.entries(rawDefs)) {
    if (inlineDefs.has(name)) continue;
    ctx._where = `$defs/${name}`;
    $defs[name] = rewriteNode(schema, ctx);
  }

  ctx._where = "index.json/properties";
  const properties = rewriteNode(registry.aggregate.doc.properties, ctx);

  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: registry.aggregate.id,
    title: registry.aggregate.doc.title,
    description: registry.aggregate.doc.description,
    type: "object",
    properties,
    required: registry.aggregate.doc.required,
    $defs,
  };
}

/** x-contract descriptors in module order (for the manifest). */
export async function readContractDescriptors(schemaRoot) {
  const registry = await loadRegistry(schemaRoot);
  const modules = orderedModules(registry);
  return modules.map((m) => ({
    module: m.relpath,
    schemaId: m.id,
    defs: Object.keys(m.doc.$defs ?? {}).sort(),
    xContract: m.xContract,
  }));
}
