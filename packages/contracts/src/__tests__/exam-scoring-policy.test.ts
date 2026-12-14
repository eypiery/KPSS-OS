/**
 * @fileoverview W9-C — the `exam-scoring-policy.v1` shared contract (WAVE9_EXECUTION_BRIEF §2 T2a, D-W9-1, §4 "W9-C").
 *
 *   (a) registration — manifest entry (shared, v1, milestone W9-C), MODULE_ORDER, index.json;
 *   (b) golden vectors — valid policies pass the Ajv-compiled resolved schema AND the hand-written predicate, their
 *       `policyHash` is the sha256 of the RFC 8785 canonical JSON of the content (recomputed with Node `crypto`, not with
 *       the package helper) and their `id` is the UUID v3 of the documented name; rejected ones fail both; the
 *       `hashMismatch` / `idMismatch` vectors are schema-valid and fail only their identity rule;
 *   (c) the KPSS v1 policy is the D-W9-1 rule for `BaselineTarget.KPSS_V1.examVersionId`, and the exact net of the rule
 *       equals the legacy formula `correct - wrong / 4.0` on every golden case;
 *   (d) TS mirror parity — the field list equals the closed schema object (with a bite).
 *
 * Hermetic: no network, no DB.
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { MODULE_ORDER } from "../../../../contracts/codegen/bundle.mjs";
import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import {
  EXAM_SCORING_POLICY_FIELDS,
  EXAM_SCORING_POLICY_ID_NAMESPACE,
  EXAM_SCORING_RULE_KINDS,
  computeExamScoringPolicyHash,
  examScoringNet,
  examScoringPolicyCanonicalJson,
  examScoringPolicyIdName,
  hasExamScoringPolicyHashIntegrity,
  isExamScoringPolicy,
  type ExamScoringPolicyV1,
} from "../exam-scoring-policy.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";
import { keCanonicalJson } from "../knowledge-engine-canonical-json.js";

const MODULE = "shared/exam-scoring-policy.v1.json";
/** `BaselineTarget.KPSS_V1.examVersionId` (platform-preparation) = the deterministic Exam Catalog id of KPSS v1. */
const KPSS_V1_EXAM_VERSION_ID = "c82f749e-1497-3b9b-b450-a541160f4f3f";
const KPSS_V1_PROVENANCE = "legacy:services/exams-api/src/domain/net-calculator.ts + src/domain/net.ts";

type Json = Record<string, unknown>;
interface SchemaNode {
  enum?: string[];
  properties?: Record<string, SchemaNode>;
  additionalProperties?: boolean;
  minimum?: number;
  maximum?: number;
}
interface Golden {
  contract: string;
  contractVersion: number;
  vectors: Array<{ name: string; canonical: string; idName: string; policy: Json }>;
  netCases: Array<{ correct: number; wrong: number; wrongAnswersPerDeduction: number; net: string }>;
  rejected: Array<{ name: string; policy: Json }>;
  hashMismatch: Array<{ name: string; policy: Json }>;
  idMismatch: Array<{ name: string; policy: Json }>;
}

let schema: { "x-contract": Json; $defs: Record<string, SchemaNode> };
let golden: Golden;
let validate: ((v: unknown) => boolean) & { errors?: unknown };

const sha256 = (s: string) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
/** Java `UUID.nameUUIDFromBytes` (MD5, version 3). */
function nameUuid(name: string): string {
  const h = createHash("md5").update(Buffer.from(name, "utf8")).digest();
  h[6] = (h[6]! & 0x0f) | 0x30;
  h[8] = (h[8]! & 0x3f) | 0x80;
  const x = h.toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
const contentOf = (p: Json) => ({
  examVersionId: p.examVersionId,
  netScale: p.netScale,
  provenance: p.provenance,
  ruleKind: p.ruleKind,
  wrongAnswersPerDeduction: p.wrongAnswersPerDeduction,
});

beforeAll(async () => {
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8"));
  golden = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance/exam-catalog.scoring-policy.v1.golden.json"), "utf8")) as Golden;
  validate = (await resolveGraph()).def(MODULE, "ExamScoringPolicy");
});

describe("W9-C exam-scoring-policy.v1 — (a) registration", () => {
  it("is a v1 shared contract in the manifest, registered in MODULE_ORDER and reachable from index.json", async () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === MODULE);
    expect(entry).toBeDefined();
    expect(entry!.kind).toBe("shared");
    expect(entry!.name).toBe("examCatalog.scoringPolicy");
    expect(entry!.version).toBe(1);
    expect(entry!.milestone).toBe("W9-C");
    expect(MODULE_ORDER).toContain(MODULE);
    expect(await readFile(path.join(SCHEMA_ROOT, "index.json"), "utf8")).toContain(`${MODULE}#/$defs/ExamScoringPolicy`);
    expect(schema.$defs.ExamScoringRuleKind!.enum).toEqual([...EXAM_SCORING_RULE_KINDS]);
    expect(golden.contract).toBe("examCatalog.scoringPolicy");
    expect(golden.contractVersion).toBe(1);
  });
});

describe("W9-C exam-scoring-policy.v1 — (b) golden vectors", () => {
  it("valid policies pass schema + predicate; hash and id are re-derived independently with Node crypto", () => {
    expect(golden.vectors.length).toBeGreaterThanOrEqual(3);
    for (const g of golden.vectors) {
      expect(validate(g.policy), `${g.name}: ${JSON.stringify(validate.errors)}`).toBe(true);
      expect(isExamScoringPolicy(g.policy), g.name).toBe(true);
      const canonical = keCanonicalJson(contentOf(g.policy));
      expect(canonical, g.name).toBe(g.canonical);
      expect(examScoringPolicyCanonicalJson(g.policy as never), g.name).toBe(canonical);
      expect(g.policy.policyHash, g.name).toBe(sha256(canonical));
      expect(computeExamScoringPolicyHash(g.policy as never), g.name).toBe(g.policy.policyHash);
      expect(g.idName, g.name).toBe(`${EXAM_SCORING_POLICY_ID_NAMESPACE}:${String(g.policy.examVersionId)}:${String(g.policy.policyHash)}`);
      expect(examScoringPolicyIdName(String(g.policy.examVersionId), String(g.policy.policyHash))).toBe(g.idName);
      expect(g.policy.id, g.name).toBe(nameUuid(g.idName));
      expect(hasExamScoringPolicyHashIntegrity(g.policy as unknown as ExamScoringPolicyV1), g.name).toBe(true);
    }
  });

  it("rejected policies fail schema AND predicate", () => {
    expect(golden.rejected.length).toBeGreaterThan(8);
    for (const g of golden.rejected) {
      expect(validate(g.policy), g.name).toBe(false);
      expect(isExamScoringPolicy(g.policy), g.name).toBe(false);
    }
  });

  it("BITES: a changed member with the old hash fails the hash rule; a foreign id fails the identity rule", () => {
    for (const g of golden.hashMismatch) {
      expect(validate(g.policy), g.name).toBe(true);
      expect(isExamScoringPolicy(g.policy), g.name).toBe(true);
      expect(hasExamScoringPolicyHashIntegrity(g.policy as unknown as ExamScoringPolicyV1), g.name).toBe(false);
    }
    for (const g of golden.idMismatch) {
      expect(validate(g.policy), g.name).toBe(true);
      expect(hasExamScoringPolicyHashIntegrity(g.policy as unknown as ExamScoringPolicyV1), g.name).toBe(true);
      expect(g.policy.id, g.name).not.toBe(nameUuid(examScoringPolicyIdName(String(g.policy.examVersionId), String(g.policy.policyHash))));
    }
    expect(golden.hashMismatch.length + golden.idMismatch.length).toBeGreaterThanOrEqual(2);
  });
});

describe("W9-C exam-scoring-policy.v1 — (c) the KPSS v1 rule (D-W9-1) and its exact net", () => {
  it("the KPSS v1 vector is NET_WRONG_PENALTY / 4 / scale 2 for the KPSS v1 ExamVersion with the D-W9-1 provenance", () => {
    const kpss = golden.vectors.filter((g) => g.policy.examVersionId === KPSS_V1_EXAM_VERSION_ID);
    expect(kpss).toHaveLength(1);
    expect(kpss[0]!.policy).toMatchObject({ ruleKind: "NET_WRONG_PENALTY", wrongAnswersPerDeduction: 4, netScale: 2, provenance: KPSS_V1_PROVENANCE });
  });

  it("examScoringNet equals every golden case, and for divisor 4 the legacy formula `correct - wrong / 4.0`", () => {
    expect(golden.netCases.length).toBeGreaterThanOrEqual(6);
    for (const c of golden.netCases) {
      expect(examScoringNet(c.correct, c.wrong, c.wrongAnswersPerDeduction), JSON.stringify(c)).toBe(c.net);
      if (c.wrongAnswersPerDeduction === 4) expect((c.correct - c.wrong / 4.0).toFixed(2), JSON.stringify(c)).toBe(c.net);
    }
  });

  it("BITE: a divisor of 3 changes a net, and an inexact quotient throws (never a rounded value)", () => {
    expect(examScoringNet(20, 6, 3)).not.toBe(examScoringNet(20, 6, 4));
    expect(() => examScoringNet(1, 1, 3)).toThrow(RangeError);
    expect(() => examScoringNet(-1, 0, 4)).toThrow(RangeError);
  });
});

describe("W9-C exam-scoring-policy.v1 — (d) TS mirror parity", () => {
  const parity = (mirror: readonly string[]): string[] => {
    const node = schema.$defs.ExamScoringPolicy!;
    const declared = Object.keys(node.properties ?? {});
    const out: string[] = [];
    for (const f of declared) if (!mirror.includes(f)) out.push(`schema-only:${f}`);
    for (const f of mirror) if (!declared.includes(f)) out.push(`mirror-only:${f}`);
    if (node.additionalProperties !== false) out.push("schema-object-open");
    return out;
  };

  it("the field list equals the closed schema object; netScale is pinned to 2", () => {
    expect(parity(EXAM_SCORING_POLICY_FIELDS)).toEqual([]);
    const netScale = schema.$defs.ExamScoringPolicy!.properties!.netScale!;
    expect([netScale.minimum, netScale.maximum]).toEqual([2, 2]);
  });

  it("BITE: a renamed field is reported", () => {
    expect(parity(EXAM_SCORING_POLICY_FIELDS.map((f) => (f === "netScale" ? "scale" : f)))).toEqual(["schema-only:netScale", "mirror-only:scale"]);
  });
});
