/**
 * TypeScript mirror of the Spring Knowledge Engine delivery projection `ke-delivery-v1`
 * (`dev.kpssos.platform.knowledgeengine.delivery.DeliveryProjection`, WAVE6_EXECUTION_BRIEF §2 T9, §4 W6-K; owner decision
 * D-W6-6). Both runtimes are held to `contracts/conformance/knowledge-engine.delivery-projection.v1.golden.json`: the same
 * input yields the same outcome, the same `deliveryBody` and (hashed by the caller) the same `deliveryHash`.
 *
 * Imported by relative path only (deliberately NOT exported from `index.ts` in Wave 6). Browser-safe: no `node:crypto`;
 * `keDeliveryHash` takes the sha256 function from the caller.
 *
 * Rules (fail closed; a NOT_DELIVERABLE outcome is a hold, never an incident):
 *   - the input must be exactly one valid closed published body (`isKePublishedArtifactBody`);
 *   - `concept`, `fact_node`: verbatim;
 *   - `page`: `{ blocks: [{ blockId, blockVersion (the pin's, verbatim), resolutionMode, contentVersionId, position }] }`, resolved by
 *     `resolveKePageBlocks` (pinned → the unique CV with that semver; tracking → max publish sequence within the pin's
 *     MAJOR, never older than the pin; missing / ambiguous / malformed → fail closed);
 *   - `block`: unknown type → UNKNOWN_BLOCK_TYPE; plane ≠ the type's ratified plane → PLANE_MISMATCH; `meta_content` other
 *     than `quiz` → META_CONTENT_NOT_DELIVERABLE; `assessment` → `projectKeAssessmentForLearner(block, [])` (`edges: []`, no
 *     edge rows — C7); `quiz` → `{ quizAssessmentBlockIds, coverage }` (`scoring_policy` dropped); `worked_example`,
 *     `common_mistake` → BLOCK_TYPE_HELD; the other 23 ratified types → `{ type, body }` verbatim;
 *   - every delivery body then passes the forbidden learner key scan (`QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY`, mirrored
 *     verbatim by `DeliveryScan.FORBIDDEN_LEARNER_KEY_SOURCE`) and the leak-canary sentinel scan.
 */

import type {
  KeDeliveryBlockBody,
  KeDeliveryPageBody,
  KeDeliveryProjectionVersion,
  KeDeliveryResolvedBlock,
  KePublishedConceptBody,
  KePublishedFactNodeBody,
} from "./generated/index.js";
import { keCanonicalJson } from "./knowledge-engine-canonical-json.js";
import { isKeLowerUuid, isKePublishedArtifactBody } from "./knowledge-engine-contracts.js";
import { QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY, projectKeAssessmentForLearner } from "./question-delivery.js";

/** The projection version carried by every KE delivery artifact. */
export const KE_DELIVERY_PROJECTION_VERSION: KeDeliveryProjectionVersion = "ke-delivery-v1";

export type { KeDeliveryBlockBody, KeDeliveryPageBody, KeDeliveryProjectionVersion, KeDeliveryResolvedBlock };

/** One `ke-delivery-v1` delivery body (schema `KeDeliveryBody`: exactly one of the four closed kind bodies). */
export type KeDeliveryBodyValue = KePublishedConceptBody | KePublishedFactNodeBody | KeDeliveryBlockBody | KeDeliveryPageBody;

/** The synthetic leak-canary marker (mirror of `DeliveryScan.SENTINEL_MARKER`); matched ASCII case-insensitively. */
export const KE_DELIVERY_SENTINEL_MARKER = "LEAK-CANARY" as const;

/** Stable NOT_DELIVERABLE reasons (mirror of `DeliveryOutcome.Reason`, same order). */
export const KE_DELIVERY_NOT_DELIVERABLE_REASONS = [
  "INVALID_PUBLISHED_BODY",
  "UNKNOWN_BLOCK_TYPE",
  "PLANE_MISMATCH",
  "META_CONTENT_NOT_DELIVERABLE",
  "BLOCK_TYPE_HELD",
  "ASSESSMENT_PROJECTION_REJECTED",
  "QUIZ_PROJECTION_REJECTED",
  "FORBIDDEN_KEY",
  "SENTINEL_VALUE",
  "PAGE_BLOCK_MISSING",
  "PAGE_BLOCK_AMBIGUOUS",
  "PAGE_BLOCK_ROW_INVALID",
  "INVALID_INPUT",
] as const;
export type KeDeliveryNotDeliverableReason = (typeof KE_DELIVERY_NOT_DELIVERABLE_REASONS)[number];

export type KeDeliveryBlockTreatment = "VERBATIM" | "ASSESSMENT_PROJECTION" | "QUIZ_ALLOW_LIST" | "HELD";
export type KeDeliveryPlane = "knowledge" | "meta_content";

export interface KeDeliveryBlockTypeRule {
  readonly type: string;
  readonly ratifiedPlane: KeDeliveryPlane;
  readonly treatment: KeDeliveryBlockTreatment;
  /** The `docs/knowledge-engine/Block_Types.md` line of the type's "Required Fields". */
  readonly requiredFieldsLine: number;
  readonly requiredFields: readonly string[];
}

const rule = (type: string, treatment: KeDeliveryBlockTreatment, requiredFieldsLine: number, ...requiredFields: string[]): KeDeliveryBlockTypeRule => ({
  type,
  ratifiedPlane: "knowledge",
  treatment,
  requiredFieldsLine,
  requiredFields,
});

/** The 28 ratified block types in the Core `RATIFIED_BLOCK_TYPES` order (mirror of `BlockDeliveryPolicy.RATIFIED_TYPES`). */
export const KE_DELIVERY_BLOCK_POLICY: readonly KeDeliveryBlockTypeRule[] = [
  rule("definition", "VERBATIM", 342, "term", "canonical_definition", "genus_differentia"),
  rule("concept", "VERBATIM", 384, "primary_concept", "mental_model"),
  rule("explanation", "VERBATIM", 426, "explains", "causal_chain"),
  rule("rule", "VERBATIM", 468, "rule_statement", "scope_conditions", "exceptions"),
  rule("formula", "VERBATIM", 510, "formula_expression", "variables", "units"),
  rule("comparison", "VERBATIM", 552, "compared_items", "dimensions"),
  rule("example", "VERBATIM", 636, "illustrated_concept", "instance", "exampleOf_edge"),
  rule("timeline", "VERBATIM", 724, "events", "order"),
  rule("map_reference", "VERBATIM", 964, "spatial_ref", "located_elements", "alt_text"),
  rule("procedure", "VERBATIM", 1052, "steps", "preconditions", "postcondition"),
  rule("assessment", "ASSESSMENT_PROJECTION", 1216, "stem", "measured_lo", "correct_answer", "answer_rationale"),
  rule("summary", "VERBATIM", 1468, "summarized_refs", "key_points"),
  rule("reference", "VERBATIM", 594, "source_identity", "cited_fact_nodes"),
  rule("table", "VERBATIM", 682, "columns", "rows", "caption"),
  rule("diagram", "VERBATIM", 764, "visual_ref", "alt_text", "described_elements"),
  rule("decision_tree", "VERBATIM", 804, "root_question", "branches", "outcomes"),
  rule("flow", "VERBATIM", 844, "stages", "transitions", "start", "end"),
  rule("visual_note", "VERBATIM", 884, "anchor_visual_ref", "note_text", "alt_text"),
  rule("checklist", "VERBATIM", 924, "items", "completion_criterion"),
  rule("worked_example", "HELD", 1008, "problem_statement", "solution_steps", "applied_refs", "variable_binding", "final_answer"),
  rule("strategy", "VERBATIM", 1092, "problem_class", "strategy_steps_or_heuristics", "applicability_conditions"),
  rule("memory_technique", "VERBATIM", 1132, "target_facts", "technique", "mapping"),
  rule("tip", "VERBATIM", 1172, "tip_text", "context_ref"),
  { type: "quiz", ratifiedPlane: "meta_content", treatment: "QUIZ_ALLOW_LIST", requiredFieldsLine: 1258, requiredFields: ["assessment_refs", "coverage", "scoring_policy"] },
  { type: "question_type", ratifiedPlane: "meta_content", treatment: "HELD", requiredFieldsLine: 1300, requiredFields: ["pattern_name", "structure", "measured_skill", "authoring_rules"] },
  rule("prerequisite", "VERBATIM", 1346),
  rule("warning", "VERBATIM", 1386, "warning_text", "context_ref", "risk"),
  rule("common_mistake", "HELD", 1426, "wrong_belief", "why_wrong", "correct_version", "misconception_edge"),
];

const POLICY_BY_TYPE: ReadonlyMap<string, KeDeliveryBlockTypeRule> = new Map(KE_DELIVERY_BLOCK_POLICY.map((r) => [r.type, r]));

/** One candidate block content-version row (mirror of `PageBlockResolver.BlockCvRow`). */
export interface KeDeliveryBlockCvRow {
  readonly contentVersionId: string;
  readonly blockId: string;
  readonly publishSequence: number;
  readonly legacySemver: string | null;
}

/** One page pin (`KePublishedPageBody.blocks[i]`). */
export interface KeDeliveryPagePin {
  readonly blockId: string;
  readonly blockVersion: string;
  readonly resolutionMode: string;
}

export type KeDeliveryPageResolution =
  | { readonly resolved: true; readonly blocks: KeDeliveryResolvedBlock[] }
  | { readonly resolved: false; readonly reason: KeDeliveryNotDeliverableReason; readonly detail: string };

export type KeDeliveryOutcome =
  | {
      readonly outcome: "DELIVERABLE";
      readonly artifactKind: "concept" | "fact_node" | "block" | "page";
      readonly deliveryBody: KeDeliveryBodyValue;
      readonly resolvedBlocks: KeDeliveryResolvedBlock[];
      /** The RFC 8785 canonical JSON of `deliveryBody` (the bytes `deliveryHash` covers). */
      readonly canonicalJson: string;
    }
  | { readonly outcome: "NOT_DELIVERABLE"; readonly reason: KeDeliveryNotDeliverableReason; readonly detail: string };

const SEMVER_RE = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const SENTINEL_RE = /LEAK-CANARY/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function semver(s: string): [bigint, bigint, bigint] {
  const [a, b, c] = s.split(".");
  return [BigInt(a!), BigInt(b!), BigInt(c!)];
}

function compareSemver(a: [bigint, bigint, bigint], b: [bigint, bigint, bigint]): number {
  for (let i = 0; i < 3; i++) {
    if (a[i]! < b[i]!) return -1;
    if (a[i]! > b[i]!) return 1;
  }
  return 0;
}

const deepCopy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Every member name or string value carrying the leak-canary sentinel, as JSON paths; `[]` when clean. */
export function findKeDeliverySentinels(value: unknown): string[] {
  const hits: string[] = [];
  const walk = (node: unknown, where: string): void => {
    if (Array.isArray(node)) {
      node.forEach((child, i) => walk(child, `${where}[${i}]`));
    } else if (isRecord(node)) {
      for (const [key, child] of Object.entries(node)) {
        if (SENTINEL_RE.test(key)) hits.push(`${where}.${key}`);
        walk(child, `${where}.${key}`);
      }
    } else if (typeof node === "string" && SENTINEL_RE.test(node)) {
      hits.push(where);
    }
  };
  walk(value, "$");
  return hits;
}

/** Every forbidden learner key at any depth (same walk and path format as the Spring `DeliveryScan.forbiddenKeys`). */
function forbiddenKeys(value: unknown): string[] {
  const hits: string[] = [];
  const walk = (node: unknown, where: string): void => {
    if (Array.isArray(node)) {
      node.forEach((child, i) => walk(child, `${where}[${i}]`));
    } else if (isRecord(node)) {
      for (const [key, child] of Object.entries(node)) {
        if (QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.test(key)) hits.push(`${where}.${key}`);
        walk(child, `${where}.${key}`);
      }
    }
  };
  walk(value, "$");
  return hits;
}

/** Resolves page pins against candidate block CV rows (mirror of `PageBlockResolver.resolve`; fail closed). */
export function resolveKePageBlocks(pins: readonly KeDeliveryPagePin[], rows: readonly KeDeliveryBlockCvRow[]): KeDeliveryPageResolution {
  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (
      !isRecord(r) ||
      !isKeLowerUuid(r.contentVersionId) ||
      !isKeLowerUuid(r.blockId) ||
      typeof r.publishSequence !== "number" ||
      !Number.isInteger(r.publishSequence) ||
      r.publishSequence < 1 ||
      typeof r.legacySemver !== "string" ||
      !SEMVER_RE.test(r.legacySemver)
    ) {
      return { resolved: false, reason: "PAGE_BLOCK_ROW_INVALID", detail: `row ${i}` };
    }
    if (seen.has(r.contentVersionId)) return { resolved: false, reason: "PAGE_BLOCK_ROW_INVALID", detail: `row ${i} repeats a content version id` };
    seen.add(r.contentVersionId);
  }
  const blocks: KeDeliveryResolvedBlock[] = [];
  for (let position = 0; position < pins.length; position++) {
    const pin = pins[position];
    if (!isRecord(pin) || !isKeLowerUuid(pin.blockId) || typeof pin.blockVersion !== "string" || !SEMVER_RE.test(pin.blockVersion)) {
      return { resolved: false, reason: "INVALID_INPUT", detail: `pin ${position}` };
    }
    let hit: KeDeliveryBlockCvRow | undefined;
    if (pin.resolutionMode === "pinned") {
      const matches = rows.filter((r) => r.blockId === pin.blockId && r.legacySemver === pin.blockVersion);
      if (matches.length === 0) return { resolved: false, reason: "PAGE_BLOCK_MISSING", detail: `pin ${position} (pinned)` };
      if (matches.length > 1) return { resolved: false, reason: "PAGE_BLOCK_AMBIGUOUS", detail: `pin ${position} (pinned)` };
      hit = matches[0];
    } else if (pin.resolutionMode === "tracking") {
      const pinned = semver(pin.blockVersion);
      let tie = false;
      for (const r of rows) {
        if (r.blockId !== pin.blockId) continue;
        if (semver(r.legacySemver!)[0] !== pinned[0]) continue; // a tracking pin never crosses its MAJOR
        if (hit === undefined || r.publishSequence > hit.publishSequence) {
          hit = r;
          tie = false;
        } else if (r.publishSequence === hit.publishSequence) {
          tie = true;
        }
      }
      if (hit === undefined) return { resolved: false, reason: "PAGE_BLOCK_MISSING", detail: `pin ${position} (tracking)` };
      if (tie) return { resolved: false, reason: "PAGE_BLOCK_AMBIGUOUS", detail: `pin ${position} (tracking)` };
      if (compareSemver(semver(hit.legacySemver!), pinned) < 0) {
        return { resolved: false, reason: "PAGE_BLOCK_MISSING", detail: `pin ${position} (tracking: latest in MAJOR is older than the pin)` };
      }
    } else {
      return { resolved: false, reason: "INVALID_INPUT", detail: `pin ${position}` };
    }
    // blockVersion is the pin's version verbatim (schema KeDeliveryResolvedBlock); contentVersionId names the resolved CV
    blocks.push({ blockId: pin.blockId, blockVersion: pin.blockVersion, resolutionMode: pin.resolutionMode as KeDeliveryResolvedBlock["resolutionMode"], contentVersionId: hit!.contentVersionId, position });
  }
  return { resolved: true, blocks };
}

const notDeliverable = (reason: KeDeliveryNotDeliverableReason, detail: string): KeDeliveryOutcome => ({ outcome: "NOT_DELIVERABLE", reason, detail });

function seal(artifactKind: "concept" | "fact_node" | "block" | "page", deliveryBody: KeDeliveryBodyValue, resolvedBlocks: KeDeliveryResolvedBlock[]): KeDeliveryOutcome {
  const keys = forbiddenKeys(deliveryBody);
  if (keys.length > 0) return notDeliverable("FORBIDDEN_KEY", keys.join(","));
  const sentinels = findKeDeliverySentinels(deliveryBody);
  if (sentinels.length > 0) return notDeliverable("SENTINEL_VALUE", sentinels.join(","));
  return { outcome: "DELIVERABLE", artifactKind, deliveryBody, resolvedBlocks, canonicalJson: keCanonicalJson(deliveryBody) };
}

function projectBlock(block: Record<string, unknown>): KeDeliveryOutcome {
  const type = block.type as string;
  const r = POLICY_BY_TYPE.get(type);
  if (r === undefined) return notDeliverable("UNKNOWN_BLOCK_TYPE", "unratified block type");
  if (block.plane !== r.ratifiedPlane) return notDeliverable("PLANE_MISMATCH", `${type} is ratified on ${r.ratifiedPlane}`);
  if (block.plane === "meta_content" && type !== "quiz") return notDeliverable("META_CONTENT_NOT_DELIVERABLE", type);
  let body: unknown;
  switch (r.treatment) {
    case "ASSESSMENT_PROJECTION":
      try {
        body = projectKeAssessmentForLearner(block, []);
      } catch (e) {
        return notDeliverable("ASSESSMENT_PROJECTION_REJECTED", e instanceof Error ? e.message : "rejected");
      }
      break;
    case "QUIZ_ALLOW_LIST": {
      const raw = block.body;
      if (!isRecord(raw) || !Object.prototype.hasOwnProperty.call(raw, "coverage")) {
        return notDeliverable("QUIZ_PROJECTION_REJECTED", "a quiz body must be an object with coverage");
      }
      body = { quizAssessmentBlockIds: deepCopy(block.quizAssessmentBlockIds), coverage: deepCopy(raw.coverage) };
      break;
    }
    case "HELD":
      return notDeliverable("BLOCK_TYPE_HELD", type);
    case "VERBATIM":
      body = deepCopy(block.body);
      break;
  }
  return seal("block", { type, body }, []);
}

/**
 * Projects one published content-version body for delivery (mirror of `DeliveryProjection.project`).
 *
 * @param publishedBody a `KePublishedArtifactBody` (the stored `content_version.body`)
 * @param blockCvRows for a page, the candidate block CV rows of its pinned blocks; must be empty for any other kind
 */
export function projectKeForDelivery(publishedBody: unknown, blockCvRows: readonly KeDeliveryBlockCvRow[] = []): KeDeliveryOutcome {
  if (!isKePublishedArtifactBody(publishedBody)) return notDeliverable("INVALID_PUBLISHED_BODY", "not a valid closed published body");
  const body = publishedBody as unknown as Record<string, unknown>;
  const kind = body.kind as string;
  if (kind !== "page" && blockCvRows.length > 0) return notDeliverable("INVALID_INPUT", "block rows are only accepted for a page");
  switch (kind) {
    case "concept":
    case "fact_node":
      return seal(kind, deepCopy(body) as unknown as KePublishedConceptBody | KePublishedFactNodeBody, []);
    case "block":
      return projectBlock(body);
    case "page": {
      const pins = (body.blocks as KeDeliveryPagePin[]).map((b) => ({ blockId: b.blockId, blockVersion: b.blockVersion, resolutionMode: b.resolutionMode }));
      const resolution = resolveKePageBlocks(pins, blockCvRows);
      if (!resolution.resolved) return notDeliverable(resolution.reason, resolution.detail);
      return seal("page", { blocks: resolution.blocks.map((b) => ({ ...b })) }, resolution.blocks);
    }
    default:
      return notDeliverable("INVALID_PUBLISHED_BODY", "unknown kind");
  }
}

/** `deliveryHash` of a DELIVERABLE outcome: lowercase hex sha256 (supplied by the caller) of its canonical JSON UTF-8 bytes. */
export function keDeliveryHash(outcome: Extract<KeDeliveryOutcome, { outcome: "DELIVERABLE" }>, sha256Hex: (utf8Text: string) => string): string {
  return sha256Hex(outcome.canonicalJson);
}
