/**
 * W6-K (WAVE6_EXECUTION_BRIEF §2 T9, §4 W6-K) — the TypeScript half of the KE delivery projection `ke-delivery-v1`:
 *   - every vector of `contracts/conformance/knowledge-engine.delivery-projection.v1.golden.json` (whose outcomes the Spring
 *     `DeliveryProjectionTest` verifies independently) yields exactly its golden outcome, delivery body and `deliveryHash`;
 *   - every Deliverable golden output has `findForbiddenLearnerKeys(deliveryBody) == []` and carries no planted sentinel;
 *   - the regex source in `DeliveryScan.java` (ONE single-line literal) equals `QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.source`
 *     (text pin, so a change on either side fails), and the sentinel marker, reason vocabulary, projection version and
 *     the 28-type policy table are the Spring ones.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { describe, expect, it } from "vitest";

import { keCanonicalJson } from "../knowledge-engine-canonical-json.js";
import {
  KE_DELIVERY_BLOCK_POLICY,
  KE_DELIVERY_NOT_DELIVERABLE_REASONS,
  KE_DELIVERY_PROJECTION_VERSION,
  KE_DELIVERY_SENTINEL_MARKER,
  findKeDeliverySentinels,
  keDeliveryHash,
  projectKeForDelivery,
  resolveKePageBlocks,
  type KeDeliveryBlockCvRow,
} from "../knowledge-engine-delivery.js";
import { QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY, findForbiddenLearnerKeys } from "../question-delivery.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const KE_DELIVERY_JAVA = "services/spring-platform/platform-knowledge-engine/src/main/java/dev/kpssos/platform/knowledgeengine/delivery";
const read = (rel: string) => readFileSync(path.join(REPO_ROOT, rel), "utf8");
const sha256 = (s: string) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Golden = any;
const GOLDEN: Golden = JSON.parse(read("contracts/conformance/knowledge-engine.delivery-projection.v1.golden.json"));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const vector = (name: string): any => {
  const v = GOLDEN.vectors.find((x: Golden) => x.name === name);
  if (!v) throw new Error(`no vector ${name}`);
  return v;
};
const run = (v: Golden) => projectKeForDelivery(v.input.body, v.input.blockCvRows as KeDeliveryBlockCvRow[]);

/** Unescapes the body of a Java string literal (`\\` → `\`, `\"` → `"`). */
const unescapeJava = (s: string) => s.replace(/\\(.)/g, "$1");

describe("W6-K KE delivery projection — TS mirror on the cross-runtime golden", () => {
  it("declares the Spring projection version and sentinel marker", () => {
    expect(GOLDEN.deliveryProjectionVersion).toBe(KE_DELIVERY_PROJECTION_VERSION);
    expect(KE_DELIVERY_PROJECTION_VERSION).toBe("ke-delivery-v1");
    expect(GOLDEN.sentinelMarker).toBe(KE_DELIVERY_SENTINEL_MARKER);
    const projection = read(`${KE_DELIVERY_JAVA}/DeliveryProjection.java`);
    expect(projection).toContain(`PROJECTION_VERSION = "${KE_DELIVERY_PROJECTION_VERSION}";`);
    const scan = read(`${KE_DELIVERY_JAVA}/DeliveryScan.java`);
    expect(scan).toContain(`SENTINEL_MARKER = "${KE_DELIVERY_SENTINEL_MARKER}";`);
  });

  it("every golden vector yields exactly its golden outcome, delivery body and deliveryHash", () => {
    let deliverable = 0;
    let held = 0;
    for (const v of GOLDEN.vectors) {
      const out = run(v);
      expect(out.outcome, v.name).toBe(v.expected.outcome);
      if (out.outcome === "DELIVERABLE") {
        expect(out.artifactKind, v.name).toBe(v.expected.artifactKind);
        expect(out.deliveryBody, v.name).toEqual(v.expected.deliveryBody);
        expect(out.canonicalJson, v.name).toBe(keCanonicalJson(v.expected.deliveryBody));
        expect(keDeliveryHash(out, sha256), v.name).toBe(v.expected.deliveryHash);
        expect(out.resolvedBlocks, v.name).toEqual(v.expected.resolvedBlocks);
        deliverable++;
      } else {
        expect(out.reason, v.name).toBe(v.expected.reason);
        held++;
      }
    }
    expect(deliverable).toBeGreaterThanOrEqual(25);
    expect(held).toBeGreaterThanOrEqual(25);
  });

  it("every Deliverable golden output has findForbiddenLearnerKeys(deliveryBody) == [] and no planted sentinel", () => {
    let sentinels = 0;
    for (const v of GOLDEN.vectors) {
      const input = JSON.stringify(v.input);
      for (const s of v.sentinels) {
        sentinels++;
        expect(input, `${v.name} input holds ${s}`).toContain(s);
        expect(s, v.name).toContain(KE_DELIVERY_SENTINEL_MARKER);
      }
      if (v.expected.outcome !== "DELIVERABLE") continue;
      expect(findForbiddenLearnerKeys(v.expected.deliveryBody), v.name).toEqual([]);
      expect(findKeDeliverySentinels(v.expected.deliveryBody), v.name).toEqual([]);
      const text = JSON.stringify(v.expected.deliveryBody);
      for (const s of v.sentinels) expect(text, `${v.name} leaks ${s}`).not.toContain(s);
      const out = run(v);
      if (out.outcome === "DELIVERABLE") expect(findForbiddenLearnerKeys(out.deliveryBody), v.name).toEqual([]);
    }
    expect(sentinels).toBeGreaterThanOrEqual(15);
  });

  it("the DeliveryScan.java regex literal equals QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.source (text pin)", () => {
    const java = read(`${KE_DELIVERY_JAVA}/DeliveryScan.java`);
    const m = /FORBIDDEN_LEARNER_KEY_SOURCE\s*=\s*"((?:[^"\\]|\\.)*)";/.exec(java);
    expect(m, "single-line literal FORBIDDEN_LEARNER_KEY_SOURCE").not.toBeNull();
    expect(unescapeJava(m![1]!)).toBe(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.source);
    expect(java).toContain("Pattern.compile(FORBIDDEN_LEARNER_KEY_SOURCE, Pattern.CASE_INSENSITIVE)");
    expect(QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.flags).toBe("i");
  });

  it("the reason vocabulary is the Spring DeliveryOutcome.Reason enum, in order", () => {
    const java = read(`${KE_DELIVERY_JAVA}/DeliveryOutcome.java`);
    const body = /enum Reason \{([\s\S]*?)\n {2}\}/.exec(java)![1]!;
    const names = [...body.matchAll(/^\s*([A-Z_]+)[,\s]*$/gm)].map((x) => x[1]);
    expect(names).toEqual([...KE_DELIVERY_NOT_DELIVERABLE_REASONS]);
    for (const v of GOLDEN.vectors) if (v.expected.reason) expect(KE_DELIVERY_NOT_DELIVERABLE_REASONS).toContain(v.expected.reason);
  });

  it("the 28-type policy table is the Spring BlockDeliveryPolicy and the golden typeTable (28 = 1 + 1 + 3 + 23)", () => {
    expect(KE_DELIVERY_BLOCK_POLICY).toHaveLength(28);
    const counts = KE_DELIVERY_BLOCK_POLICY.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.treatment]: (acc[r.treatment] ?? 0) + 1 }), {});
    expect(counts).toEqual({ VERBATIM: 23, ASSESSMENT_PROJECTION: 1, QUIZ_ALLOW_LIST: 1, HELD: 3 });
    expect(GOLDEN.breakdown).toEqual({ ratified: 28, assessmentProjection: 1, quizAllowList: 1, held: 3, verbatim: 23 });
    expect(GOLDEN.typeTable).toHaveLength(28);
    const java = read(`${KE_DELIVERY_JAVA}/BlockDeliveryPolicy.java`);
    KE_DELIVERY_BLOCK_POLICY.forEach((r, i) => {
      const row = GOLDEN.typeTable[i];
      expect(row.type).toBe(r.type);
      expect(row.ratifiedPlane, r.type).toBe(r.ratifiedPlane);
      expect(row.treatment, r.type).toBe(r.treatment);
      expect(row.blockTypesRequiredFieldsLine, r.type).toBe(r.requiredFieldsLine);
      expect(row.requiredFields, r.type).toEqual(r.requiredFields);
      expect(row.expectedOutcome, r.type).toBe(r.treatment === "HELD" ? "NOT_DELIVERABLE" : "DELIVERABLE");
      expect(run(vector(row.vector)).outcome, r.type).toBe(row.expectedOutcome);
      // the Spring table names the same type, treatment and evidence line
      const fields = r.requiredFields.map((f) => `"${f}"`).join(", ");
      const javaRow =
        r.ratifiedPlane === "meta_content"
          ? `new TypeRule("${r.type}", META_CONTENT, Treatment.${r.treatment}, ${r.requiredFieldsLine}, List.of(${fields}))`
          : `rule("${r.type}", Treatment.${r.treatment}, ${r.requiredFieldsLine}${fields ? `, ${fields}` : ""})`;
      expect(java, r.type).toContain(javaRow);
    });
    // the Core registry order
    const core = /const RATIFIED_BLOCK_TYPES = \[([\s\S]*?)\] as const;/.exec(read("src/db/schema/knowledge-engine/block.ts"))![1]!;
    expect(KE_DELIVERY_BLOCK_POLICY.map((r) => r.type)).toEqual([...core.matchAll(/"([a-z_]+)"/g)].map((x) => x[1]));
  });

  it("the plane rule, the quiz allow-list and the empty assessment edge list", () => {
    expect(run(vector("plane-definition-on-meta-content"))).toMatchObject({ outcome: "NOT_DELIVERABLE", reason: "PLANE_MISMATCH" });
    expect(run(vector("plane-quiz-on-knowledge"))).toMatchObject({ outcome: "NOT_DELIVERABLE", reason: "PLANE_MISMATCH" });
    expect(run(vector("type-question_type"))).toMatchObject({ outcome: "NOT_DELIVERABLE", reason: "META_CONTENT_NOT_DELIVERABLE" });
    expect(run(vector("type-common_mistake"))).toMatchObject({ outcome: "NOT_DELIVERABLE", reason: "BLOCK_TYPE_HELD" });
    const quiz = run(vector("type-quiz"));
    expect(quiz.outcome).toBe("DELIVERABLE");
    if (quiz.outcome === "DELIVERABLE") {
      expect(Object.keys((quiz.deliveryBody as { body: object }).body).sort()).toEqual(["coverage", "quizAssessmentBlockIds"]);
      expect(quiz.canonicalJson).not.toContain("scoring_policy");
    }
    const assessment = run(vector("type-assessment"));
    expect(assessment.outcome).toBe("DELIVERABLE");
    if (assessment.outcome === "DELIVERABLE") expect((assessment.deliveryBody as { body: { edges: unknown[] } }).body.edges).toEqual([]);
  });

  it("the page resolver mirrors Spring: pinned unique, tracking max sequence within the MAJOR, fail closed", () => {
    const B1 = "00000000-0000-4000-8000-0000000b1001";
    const cv = (n: number) => `00000000-0000-4000-8000-00000c${n.toString(16).padStart(6, "0")}`;
    const rows: KeDeliveryBlockCvRow[] = [
      { contentVersionId: cv(1), blockId: B1, publishSequence: 1, legacySemver: "1.9.0" },
      { contentVersionId: cv(2), blockId: B1, publishSequence: 2, legacySemver: "1.10.0" },
      { contentVersionId: cv(3), blockId: B1, publishSequence: 3, legacySemver: "2.0.0" },
    ];
    expect(resolveKePageBlocks([{ blockId: B1, blockVersion: "1.9.0", resolutionMode: "tracking" }], rows)).toEqual({
      resolved: true,
      blocks: [{ blockId: B1, blockVersion: "1.9.0", resolutionMode: "tracking", contentVersionId: cv(2), position: 0 }],
    });
    expect(resolveKePageBlocks([{ blockId: B1, blockVersion: "1.11.0", resolutionMode: "tracking" }], rows)).toMatchObject({ resolved: false, reason: "PAGE_BLOCK_MISSING" });
    expect(resolveKePageBlocks([{ blockId: B1, blockVersion: "1.0.0", resolutionMode: "pinned" }], rows)).toMatchObject({ resolved: false, reason: "PAGE_BLOCK_MISSING" });
    expect(resolveKePageBlocks([{ blockId: B1, blockVersion: "1.0.0", resolutionMode: "floating" }], rows)).toMatchObject({ resolved: false, reason: "INVALID_INPUT" });
    expect(resolveKePageBlocks([], [{ ...rows[0]!, publishSequence: 1.5 }])).toMatchObject({ resolved: false, reason: "PAGE_BLOCK_ROW_INVALID" });
  });

  it("every Deliverable golden output validates against the registered knowledge-engine-delivery.v1 schema (W6-C seam)", () => {
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    for (const dir of ["shared", "queries"]) {
      for (const f of readdirSync(path.join(REPO_ROOT, "contracts/schema", dir))) {
        if (f.endsWith(".json")) ajv.addSchema(JSON.parse(read(`contracts/schema/${dir}/${f}`)));
      }
    }
    const base = "https://contracts.kpss-os.dev/schema/shared/knowledge-engine-delivery.v1.json#/$defs/";
    const body = ajv.getSchema(`${base}KeDeliveryBody`)!;
    const resolved = ajv.getSchema(`${base}KeDeliveryResolvedBlock`)!;
    const version = ajv.getSchema(`${base}KeDeliveryProjectionVersion`)!;
    expect(body, "KeDeliveryBody registered").toBeDefined();
    expect(version(KE_DELIVERY_PROJECTION_VERSION)).toBe(true);
    let checked = 0;
    for (const v of GOLDEN.vectors) {
      if (v.expected.outcome !== "DELIVERABLE") continue;
      expect(body(v.expected.deliveryBody), `${v.name}: ${JSON.stringify(body.errors)}`).toBe(true);
      for (const b of v.expected.resolvedBlocks) expect(resolved(b), `${v.name}: ${JSON.stringify(resolved.errors)}`).toBe(true);
      if (v.expected.artifactKind === "page") expect(v.expected.resolvedBlocks, v.name).toEqual(v.expected.deliveryBody.blocks);
      else expect(v.expected.resolvedBlocks, v.name).toEqual([]);
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(25);
  });

  it("the projection does not mutate its input and is deterministic", () => {
    for (const v of GOLDEN.vectors) {
      const before = JSON.stringify(v.input);
      const a = run(v);
      const b = run(v);
      expect(JSON.stringify(v.input), v.name).toBe(before);
      expect(a, v.name).toEqual(b);
    }
  });
});
