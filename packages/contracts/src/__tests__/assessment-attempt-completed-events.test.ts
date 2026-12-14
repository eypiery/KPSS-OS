/**
 * @fileoverview W9-C — the `assessment.attempt.completed` v1 event contract (WAVE9_EXECUTION_BRIEF §2 T6, D-W9-3,
 * §4 "W9-C").
 *
 * Contract-level proofs only: registration and generation, the Ajv-compiled validator of the resolved schema, the
 * golden vectors, the hand-written predicate parity-locked to that validator, the cross-field rules (aggregate
 * identity, tally integrity) with one bite per rule, the T6 payload bound (per question ONLY `{questionVersionId,
 * outcome}`), the closed field sets (with a bite) and the max-size golden: n = 120, every bounded string at its maximum,
 * serialized UTF-8 JSON < 16 384 bytes (the foundation `platform_outbox` CHECK; W9-E proves the real jsonb insert).
 * The producer (outbox row in the submit transaction) is W9-E.
 *
 * Hermetic: no network, no DB.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { MODULE_ORDER } from "../../../../contracts/codegen/bundle.mjs";
import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import {
  ASSESSMENT_ATTEMPT_COMPLETED_AGGREGATE_TYPE,
  ASSESSMENT_ATTEMPT_COMPLETED_EVENT_TYPE,
  ASSESSMENT_ATTEMPT_COMPLETED_PAYLOAD_FIELDS,
  ASSESSMENT_ATTEMPT_COMPLETED_PRODUCER,
  ASSESSMENT_ATTEMPT_COMPLETED_QUESTION_FIELDS,
  ASSESSMENT_ATTEMPT_COMPLETED_SECTION_FIELDS,
  ASSESSMENT_ATTEMPT_COMPLETED_V1_EVENT_VERSION,
  ASSESSMENT_ATTEMPT_OUTCOMES,
  ASSESSMENT_OUTBOX_MAX_ENVELOPE_BYTES,
  hasAssessmentAttemptCompletedAggregateIdentity,
  hasAssessmentAttemptCompletedTallyIntegrity,
  validateAssessmentAttemptCompletedV1Event,
  type AssessmentAttemptCompletedV1Event,
} from "../assessment-attempt-completed-events.js";
import { createEnrichedEventEnvelope } from "../events.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import { QUESTION_BANK_SUBJECTS } from "../question-bank-contracts.js";

const MODULE = "events/assessment-attempt-completed.v1.json";
/** Headroom bound of the max-size golden under the 16 384-byte `pg_column_size` outbox CHECK. */
const MAX_GOLDEN_BYTES = 12288;

type Json = Record<string, unknown>;
interface SchemaNode {
  enum?: string[];
  const?: string;
  maxItems?: number;
  items?: SchemaNode;
  properties?: Record<string, SchemaNode>;
  additionalProperties?: boolean;
}
interface Golden {
  contract: string;
  contractVersion: number;
  vectors: Array<{ name: string; envelope: Json }>;
  rejected: Array<{ name: string; envelope: Json }>;
  integrityOnly: Array<{ name: string; rule: "aggregateIdentity" | "tally"; envelope: Json }>;
}
interface MaxGolden {
  contract: string;
  maxSerializedBytes: number;
  serializedBytes: number;
  envelope: AssessmentAttemptCompletedV1Event;
}

let schema: { "x-contract": Json; $defs: Record<string, SchemaNode> };
let golden: Golden;
let maxGolden: MaxGolden;
let validate: ((v: unknown) => boolean) & { errors?: unknown };

beforeAll(async () => {
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8"));
  golden = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance/assessment.attempt-completed.v1.golden.json"), "utf8")) as Golden;
  maxGolden = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance/assessment.attempt-completed.max-size.v1.golden.json"), "utf8")) as MaxGolden;
  validate = (await resolveGraph()).def(MODULE, "AssessmentAttemptCompletedEvent");
});

const rulesHold = (e: unknown) =>
  hasAssessmentAttemptCompletedAggregateIdentity(e as AssessmentAttemptCompletedV1Event) &&
  hasAssessmentAttemptCompletedTallyIntegrity((e as AssessmentAttemptCompletedV1Event).payload);

describe("W9-C assessment.attempt.completed v1 — registration", () => {
  it("is registered in the manifest as a v1 event with producer, aggregate and milestone", () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === MODULE);
    expect(entry).toBeDefined();
    expect(entry!.kind).toBe("event");
    expect(entry!.eventType).toBe(ASSESSMENT_ATTEMPT_COMPLETED_EVENT_TYPE);
    expect(entry!.envelopeMajor).toBe(1);
    expect(entry!.milestone).toBe("W9-C");
    expect(MODULE_ORDER).toContain(MODULE);
    expect(schema["x-contract"].aggregateType).toBe(ASSESSMENT_ATTEMPT_COMPLETED_AGGREGATE_TYPE);
    expect(schema["x-contract"].producer).toBe(ASSESSMENT_ATTEMPT_COMPLETED_PRODUCER);
    expect(schema.$defs.AssessmentAttemptCompletedAggregateType!.const).toBe(ASSESSMENT_ATTEMPT_COMPLETED_AGGREGATE_TYPE);
    expect(schema.$defs.AssessmentAttemptOutcome!.enum).toEqual([...ASSESSMENT_ATTEMPT_OUTCOMES]);
    expect(golden.contract).toBe("assessment.attempt.completed");
    expect(golden.contractVersion).toBe(1);
  });

  it("sections are bounded by the QuestionSubject wire values and questions by the D-W9-6 maximum", () => {
    const p = schema.$defs.AssessmentAttemptCompletedPayload!.properties!;
    expect(p.sections!.maxItems).toBe(QUESTION_BANK_SUBJECTS.length);
    expect(p.questions!.maxItems).toBe(120);
  });
});

describe("W9-C assessment.attempt.completed v1 — golden vectors and predicate parity", () => {
  it("every valid vector validates against the schema AND the predicate, with both cross-field rules", () => {
    expect(golden.vectors.length).toBeGreaterThanOrEqual(3);
    for (const g of golden.vectors) {
      expect(validate(g.envelope), `${g.name}: ${JSON.stringify(validate.errors)}`).toBe(true);
      expect(validateAssessmentAttemptCompletedV1Event(g.envelope), g.name).toBe(true);
      expect(rulesHold(g.envelope), g.name).toBe(true);
    }
  });

  it("every rejected vector is rejected by the schema AND the predicate", () => {
    expect(golden.rejected.length).toBeGreaterThan(15);
    for (const g of golden.rejected) {
      expect(validate(g.envelope), g.name).toBe(false);
      expect(validateAssessmentAttemptCompletedV1Event(g.envelope), g.name).toBe(false);
    }
  });

  it("integrityOnly vectors are schema-valid and break exactly their one rule (bites)", () => {
    const rules = new Set<string>();
    for (const g of golden.integrityOnly) {
      expect(validate(g.envelope), `${g.name}: ${JSON.stringify(validate.errors)}`).toBe(true);
      expect(validateAssessmentAttemptCompletedV1Event(g.envelope), g.name).toBe(true);
      const e = g.envelope as unknown as AssessmentAttemptCompletedV1Event;
      expect(hasAssessmentAttemptCompletedAggregateIdentity(e), g.name).toBe(g.rule !== "aggregateIdentity");
      expect(hasAssessmentAttemptCompletedTallyIntegrity(e.payload), g.name).toBe(g.rule !== "tally");
      rules.add(g.rule);
    }
    expect([...rules].sort()).toEqual(["aggregateIdentity", "tally"]);
  });

  it("the strict enriched factory produces a valid event", () => {
    const payload = (golden.vectors[0]!.envelope as unknown as AssessmentAttemptCompletedV1Event).payload;
    const e = createEnrichedEventEnvelope({
      eventId: "9c000000-0000-4000-8000-0000000000e1",
      type: ASSESSMENT_ATTEMPT_COMPLETED_EVENT_TYPE,
      version: ASSESSMENT_ATTEMPT_COMPLETED_V1_EVENT_VERSION,
      occurredAt: "2026-11-20T10:15:30.123456Z",
      traceId: payload.attemptId,
      producer: ASSESSMENT_ATTEMPT_COMPLETED_PRODUCER,
      payload,
      aggregateType: ASSESSMENT_ATTEMPT_COMPLETED_AGGREGATE_TYPE,
      aggregateId: payload.attemptId,
      aggregateVersion: 1,
      correlationId: payload.attemptId,
      causationId: null,
    });
    expect(validate(e), JSON.stringify(validate.errors)).toBe(true);
    expect(validateAssessmentAttemptCompletedV1Event(e)).toBe(true);
  });
});

describe("W9-C assessment.attempt.completed v1 — the T6 payload bound and TS mirror parity", () => {
  const parity = (mirror: readonly string[], def: string): string[] => {
    const node = schema.$defs[def]!;
    const declared = Object.keys(node.properties ?? {});
    const out: string[] = [];
    for (const f of declared) if (!mirror.includes(f)) out.push(`schema-only:${f}`);
    for (const f of mirror) if (!declared.includes(f)) out.push(`mirror-only:${f}`);
    if (node.additionalProperties !== false) out.push("schema-object-open");
    return out;
  };

  it("a question carries exactly {questionVersionId, outcome}: no selected option, key, content hash or concept ids", () => {
    expect(Object.keys(schema.$defs.AssessmentAttemptCompletedQuestion!.properties!)).toEqual(["questionVersionId", "outcome"]);
    const all = JSON.stringify(schema.$defs.AssessmentAttemptCompletedPayload) + JSON.stringify(schema.$defs.AssessmentAttemptCompletedQuestion);
    for (const k of ["selectedOptionId", "correctOptionId", "contentHash", "conceptIds", "rubric", "rationale"]) expect(all, k).not.toContain(`"${k}"`);
  });

  it("every closed payload object's field list equals the schema", () => {
    expect(parity(ASSESSMENT_ATTEMPT_COMPLETED_PAYLOAD_FIELDS, "AssessmentAttemptCompletedPayload")).toEqual([]);
    expect(parity(ASSESSMENT_ATTEMPT_COMPLETED_SECTION_FIELDS, "AssessmentAttemptCompletedSection")).toEqual([]);
    expect(parity(ASSESSMENT_ATTEMPT_COMPLETED_QUESTION_FIELDS, "AssessmentAttemptCompletedQuestion")).toEqual([]);
  });

  it("BITE: an added concept-id field is reported", () => {
    expect(parity([...ASSESSMENT_ATTEMPT_COMPLETED_QUESTION_FIELDS, "conceptIds"], "AssessmentAttemptCompletedQuestion")).toEqual(["mirror-only:conceptIds"]);
  });
});

describe("W9-C assessment.attempt.completed v1 — max-size golden (n = 120, under the 16 384-byte outbox CHECK)", () => {
  it("validates with both rules, holds 120 questions and 5 sections, and serializes to <= 12 288 (< 16 384) UTF-8 bytes", () => {
    const e = maxGolden.envelope;
    expect(validate(e), JSON.stringify(validate.errors)).toBe(true);
    expect(validateAssessmentAttemptCompletedV1Event(e)).toBe(true);
    expect(rulesHold(e)).toBe(true);
    expect(e.payload.questions).toHaveLength(120);
    expect(e.payload.sections).toHaveLength(QUESTION_BANK_SUBJECTS.length);
    for (const k of ["traceId", "correlationId", "causationId", "producer"] as const) expect(String(e[k]).length, k).toBe(64);
    expect(String(e.version).length).toBe(16);
    expect(String(e.tracestate).length).toBe(512);
    const bytes = Buffer.byteLength(JSON.stringify(e), "utf8");
    expect(bytes).toBe(maxGolden.serializedBytes);
    expect(maxGolden.maxSerializedBytes).toBe(MAX_GOLDEN_BYTES);
    expect(bytes).toBeLessThanOrEqual(MAX_GOLDEN_BYTES);
    expect(bytes).toBeLessThan(ASSESSMENT_OUTBOX_MAX_ENVELOPE_BYTES);
  });

  it("one more question, or one more character on any bounded string, is rejected", () => {
    const e = maxGolden.envelope;
    const more = structuredClone(e);
    more.payload.questions.push({ questionVersionId: "00000000-0000-3000-8000-000000000121", outcome: "BLANK" });
    expect(validate(more)).toBe(false);
    expect(validateAssessmentAttemptCompletedV1Event(more)).toBe(false);
    for (const k of ["traceId", "correlationId", "causationId", "producer"] as const) {
      const over = { ...e, [k]: `${String(e[k])}a` };
      expect(validate(over), k).toBe(false);
      expect(validateAssessmentAttemptCompletedV1Event(over), k).toBe(false);
    }
  });
});
