/**
 * @fileoverview Canonical runtime surface of the W9-C `exam-scoring-policy.v1` shared contract
 * (`contracts/schema/shared/exam-scoring-policy.v1.json`; WAVE9_EXECUTION_BRIEF §2 T2a, D-W9-1, §4 "W9-C").
 *
 * The immutable scoring policy of ONE published Exam Catalog ExamVersion (stored insert-only by W9-K in
 * `exam_catalog.exam_scoring_policy`, V022). KPSS v1 = `NET_WRONG_PENALTY`, 4 wrong answers per deduction, scale 2 —
 * the rule of the two legacy formula copies (`services/exams-api/src/domain/net-calculator.ts`, `src/domain/net.ts`).
 *
 *  - {@link isExamScoringPolicy}: the CLOSED schema domain;
 *  - {@link computeExamScoringPolicyHash}: `sha256(JCS({examVersionId, netScale, provenance, ruleKind,
 *    wrongAnswersPerDeduction}))`, lowercase hex (browser-safe: no `node:crypto`);
 *  - {@link examScoringPolicyIdName}: the name whose RFC 4122 MD5 name-based UUID v3 is the deterministic `id`
 *    (the MD5 step is left to the caller: this package carries no MD5);
 *  - {@link hasExamScoringPolicyHashIntegrity}: `policyHash` equals the hash of the content;
 *  - {@link examScoringNet}: the exact scale-2 net of the rule, as a decimal string.
 * Parity-locked in `src/__tests__/exam-scoring-policy.test.ts` and `neutral-parity.ts`.
 */

import { keCanonicalJson } from "./knowledge-engine-canonical-json.js";
import { learningSha256Hex, learningUtf8Bytes } from "./learning-text-digest.js";

export const EXAM_SCORING_POLICY_CONTRACT_NAME = "examCatalog.scoringPolicy" as const;
/** The closed rule kinds (schema `ExamScoringRuleKind`, = the V022 CHECK). */
export const EXAM_SCORING_RULE_KINDS = ["NET_WRONG_PENALTY"] as const;
/** The only net scale (the legacy `NUMERIC(5,2)` net). */
export const EXAM_SCORING_NET_SCALE = 2 as const;
/** Upper bound of `provenance` (the V022 CHECK). */
export const EXAM_SCORING_PROVENANCE_MAX_LENGTH = 500 as const;
/** The UUID v3 name prefix of the deterministic policy id. */
export const EXAM_SCORING_POLICY_ID_NAMESPACE = "kpss-os:exam-catalog:v1:scoring-policy" as const;
/** The declared (and only permitted) keys, in schema order. */
export const EXAM_SCORING_POLICY_FIELDS = ["id", "examVersionId", "ruleKind", "wrongAnswersPerDeduction", "netScale", "policyHash", "provenance"] as const;
/** The hashed members (the policy without `id` / `policyHash`). */
export const EXAM_SCORING_POLICY_HASHED_FIELDS = ["examVersionId", "netScale", "provenance", "ruleKind", "wrongAnswersPerDeduction"] as const;

export type ExamScoringRuleKindV1 = (typeof EXAM_SCORING_RULE_KINDS)[number];

/** One immutable scoring policy (CLOSED). */
export interface ExamScoringPolicyV1 {
  id: string;
  examVersionId: string;
  ruleKind: ExamScoringRuleKindV1;
  wrongAnswersPerDeduction: number;
  netScale: number;
  policyHash: string;
  provenance: string;
}

export type ExamScoringPolicyContent = Pick<ExamScoringPolicyV1, (typeof EXAM_SCORING_POLICY_HASHED_FIELDS)[number]>;

const LOWER_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** True iff `v` is a valid CLOSED `ExamScoringPolicy` (schema domain; the hash rule is {@link hasExamScoringPolicyHashIntegrity}). */
export function isExamScoringPolicy(v: unknown): v is ExamScoringPolicyV1 {
  if (!isRecord(v)) return false;
  const keys = Object.keys(v);
  if (keys.length !== EXAM_SCORING_POLICY_FIELDS.length) return false;
  if (!keys.every((k) => (EXAM_SCORING_POLICY_FIELDS as readonly string[]).includes(k))) return false;
  if (typeof v.id !== "string" || !LOWER_UUID_RE.test(v.id)) return false;
  if (typeof v.examVersionId !== "string" || !LOWER_UUID_RE.test(v.examVersionId)) return false;
  if (!(EXAM_SCORING_RULE_KINDS as readonly unknown[]).includes(v.ruleKind)) return false;
  const d = v.wrongAnswersPerDeduction;
  if (typeof d !== "number" || !Number.isInteger(d) || d < 1 || d > 32767) return false;
  if (v.netScale !== EXAM_SCORING_NET_SCALE) return false;
  if (typeof v.policyHash !== "string" || !SHA256_HEX_RE.test(v.policyHash)) return false;
  if (typeof v.provenance !== "string") return false;
  const len = [...v.provenance].length;
  return len >= 1 && len <= EXAM_SCORING_PROVENANCE_MAX_LENGTH;
}

/** The RFC 8785 canonical JSON of the hashed members (keys in UTF-16 code-unit order). */
export function examScoringPolicyCanonicalJson(content: ExamScoringPolicyContent): string {
  return keCanonicalJson({
    examVersionId: content.examVersionId,
    netScale: content.netScale,
    provenance: content.provenance,
    ruleKind: content.ruleKind,
    wrongAnswersPerDeduction: content.wrongAnswersPerDeduction,
  });
}

/** `sha256(JCS(policy without id / policyHash))`, lowercase hex. */
export function computeExamScoringPolicyHash(content: ExamScoringPolicyContent): string {
  return learningSha256Hex(learningUtf8Bytes(examScoringPolicyCanonicalJson(content)));
}

/** The UTF-8 name whose RFC 4122 MD5 name-based UUID v3 (computed by the Java owner) is the policy `id`. */
export function examScoringPolicyIdName(examVersionId: string, policyHash: string): string {
  return `${EXAM_SCORING_POLICY_ID_NAMESPACE}:${examVersionId}:${policyHash}`;
}

/** True iff `policy.policyHash` is the hash of its content. */
export function hasExamScoringPolicyHashIntegrity(policy: ExamScoringPolicyV1): boolean {
  return policy.policyHash === computeExamScoringPolicyHash(policy);
}

/**
 * The exact net of `NET_WRONG_PENALTY` at scale 2 as a plain decimal string (`"7.50"`, `"-1.25"`, `"0.00"`):
 * `correct - wrong / wrongAnswersPerDeduction`, EXACT (T6): a quotient that is not a multiple of 0.01 throws (never
 * for the KPSS v1 divisor 4, whose quotients are multiples of 0.25). Integer arithmetic only.
 */
export function examScoringNet(correct: number, wrong: number, wrongAnswersPerDeduction: number): string {
  for (const [name, n] of [
    ["correct", correct],
    ["wrong", wrong],
  ] as const) {
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(`${name} must be a non-negative integer`);
  }
  if (!Number.isInteger(wrongAnswersPerDeduction) || wrongAnswersPerDeduction < 1) throw new RangeError("wrongAnswersPerDeduction must be >= 1");
  // hundredths: correct*100 - wrong*100 / d, exact
  const num = wrong * 100;
  if (num % wrongAnswersPerDeduction !== 0) throw new RangeError("the net is not exact at scale 2");
  const hundredths = correct * 100 - num / wrongAnswersPerDeduction;
  const sign = hundredths < 0 ? "-" : "";
  const abs = Math.abs(hundredths);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
