/**
 * @fileoverview W9-C — the `assessment.getHistoricalResultsBaseline` v1 query contract (WAVE9_EXECUTION_BRIEF §2 T7,
 * T8, T9, §4 "W9-C" / "W9-B").
 *
 *   (a) registration — manifest entry (query, v1, milestone W9-C, the internal transport naming the one caller and the
 *       ceiling), its MODULE_ORDER position next to `assessment.get-exam-snapshot`, index.json;
 *   (b) single-message golden vectors — valid requests / responses pass the Ajv-compiled resolved schema AND the
 *       hand-written predicate AND the page / record order rules; rejected ones fail schema and predicate; `orderOnly`
 *       vectors are schema-valid and fail only their order rule;
 *   (c) the 3-page keyset golden (W9-H's stub, W9-B's live lane): pages chain by cursor, end in `null`, cover >= 4
 *       users including an `exams: []` user and a user with topics, and W9-L's seed users appear exactly as W9-L's
 *       frozen T7 records (`services/exams-api/src/__tests__/fixtures/w9-historical-record-hashes.v1.json`);
 *   (d) the T7 canonical hash — the TS helper reproduces W9-L's canonical text and hash byte-for-byte, the hash changes
 *       on every T7-relevant change (null vs "", a microsecond, a net) and is stable under row order;
 *   (e) encodings and ceilings — 6-digit `Z` timestamps, `net` a JSON number with the snapshot's domain, no Preparation
 *       key, `limit` 1..20; the max-size sizing golden;
 *   (f) TS mirror parity — every closed object's field list equals the schema (with a bite).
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
  ASSESSMENT_HISTORICAL_BASELINE_CALLER_ID,
  ASSESSMENT_HISTORICAL_BASELINE_MAX_LIMIT,
  ASSESSMENT_HISTORICAL_BASELINE_PATH,
  HISTORICAL_BASELINE_EXAM_FIELDS,
  HISTORICAL_BASELINE_REQUEST_FIELDS,
  HISTORICAL_BASELINE_RESPONSE_FIELDS,
  HISTORICAL_BASELINE_SUBJECT_RESULT_FIELDS,
  HISTORICAL_BASELINE_TOPIC_RESULT_FIELDS,
  HISTORICAL_BASELINE_USER_FIELDS,
  assessmentHistoricalRecordCanonicalJson,
  computeAssessmentHistoricalRecordHash,
  hasHistoricalResultsBaselinePageOrder,
  hasHistoricalResultsBaselineRecordOrder,
  isGetHistoricalResultsBaselineRequest,
  isGetHistoricalResultsBaselineResponse,
  type GetHistoricalResultsBaselineResponseV1,
  type HistoricalBaselineExamV1,
} from "../assessment-historical-baseline.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const MODULE = "queries/assessment.get-historical-results-baseline.v1.json";
const L_HASHES = "services/exams-api/src/__tests__/fixtures/w9-historical-record-hashes.v1.json";
const L_SEED = "services/exams-api/src/__tests__/fixtures/w9-legacy-seed.v1.json";

type Json = Record<string, unknown>;
type Validate = ((v: unknown) => boolean) & { errors?: unknown };
interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  pattern?: string;
  minimum?: number;
  maximum?: number;
  multipleOf?: number;
  properties?: Record<string, SchemaNode>;
  additionalProperties?: boolean;
}
interface Golden {
  contract: string;
  contractVersion: number;
  validRequests: Array<{ name: string; request: Json }>;
  rejectedRequests: Array<{ name: string; request: Json }>;
  validResponses: Array<{ name: string; limit: number; response: Json }>;
  rejectedResponses: Array<{ name: string; response: Json }>;
  orderOnly: Array<{ name: string; limit: number; record?: boolean; response: Json }>;
}
interface PagesGolden {
  contract: string;
  limit: number;
  pages: Array<{ request: Json; response: GetHistoricalResultsBaselineResponseV1 }>;
  recordHashes: Array<{ id: string; userId: string; sha256: string }>;
}
interface MaxGolden {
  serializedBytes: number;
  recordSerializedBytes: number;
  recordSha256: string;
  response: GetHistoricalResultsBaselineResponseV1;
}

let schema: { "x-contract": Json; $defs: Record<string, SchemaNode> };
let golden: Golden;
let pagesGolden: PagesGolden;
let maxGolden: MaxGolden;
let lHashes: { records: Array<{ id: string; userId: string; sha256: string; canonical: string }> };
let lSeed: { users: Array<{ userId: string; import?: unknown }>; deletions: Array<{ examId: string }> };
let vReq: Validate;
let vRes: Validate;

const read = async <T>(rel: string): Promise<T> => JSON.parse(await readFile(path.join(REPO_ROOT, rel), "utf8")) as T;
const sha256 = (s: string) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
const pageRulesHold = (page: GetHistoricalResultsBaselineResponseV1, limit: number) =>
  hasHistoricalResultsBaselinePageOrder(page, limit) && page.users.every(hasHistoricalResultsBaselineRecordOrder);
/** W9-L's canonical T7 record → the wire exam of the query (`net` back to a JSON number). */
const wireOf = (canonical: string): HistoricalBaselineExamV1 => {
  const r = JSON.parse(canonical) as Omit<HistoricalBaselineExamV1, "subjects"> & {
    subjects: Array<Omit<HistoricalBaselineExamV1["subjects"][number], "net"> & { net: string }>;
  };
  return { ...r, subjects: r.subjects.map((s) => ({ ...s, net: Number(s.net) })) };
};

beforeAll(async () => {
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8"));
  golden = await read<Golden>("contracts/conformance/assessment.get-historical-results-baseline.v1.golden.json");
  pagesGolden = await read<PagesGolden>("contracts/conformance/assessment.get-historical-results-baseline.pages.v1.golden.json");
  maxGolden = await read<MaxGolden>("contracts/conformance/assessment.get-historical-results-baseline.max-size.v1.golden.json");
  lHashes = await read(L_HASHES);
  lSeed = await read(L_SEED);
  const g = await resolveGraph();
  vReq = g.def(MODULE, "GetHistoricalResultsBaselineRequest");
  vRes = g.def(MODULE, "GetHistoricalResultsBaselineResponse");
});

describe("W9-C assessment.getHistoricalResultsBaseline v1 — (a) registration", () => {
  it("is a v1 query in the manifest, next to assessment.get-exam-snapshot in MODULE_ORDER, reachable from index.json", async () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === MODULE);
    expect(entry).toBeDefined();
    expect(entry!.kind).toBe("query");
    expect(entry!.name).toBe("assessment.getHistoricalResultsBaseline");
    expect(entry!.version).toBe(1);
    expect(entry!.milestone).toBe("W9-C");
    expect(entry!.transport).toContain(`GET ${ASSESSMENT_HISTORICAL_BASELINE_PATH}`);
    expect(entry!.transport).toContain(`\`${ASSESSMENT_HISTORICAL_BASELINE_CALLER_ID}\` only`);
    expect(entry!.transport).toContain("ASSESSMENT_BASELINE_ONLY_CALLER_IDS");
    expect(MODULE_ORDER.indexOf(MODULE)).toBe(MODULE_ORDER.indexOf("queries/assessment.get-exam-snapshot.v1.json") + 1);
    const index = await readFile(path.join(SCHEMA_ROOT, "index.json"), "utf8");
    expect(index).toContain(`${MODULE}#/$defs/GetHistoricalResultsBaselineRequest`);
    expect(index).toContain(`${MODULE}#/$defs/GetHistoricalResultsBaselineResponse`);
    for (const g of [golden, pagesGolden]) expect(g.contract).toBe("assessment.getHistoricalResultsBaseline");
  });
});

describe("W9-C assessment.getHistoricalResultsBaseline v1 — (b) single-message golden vectors", () => {
  it("valid requests pass schema and predicate; rejected ones fail both", () => {
    for (const g of golden.validRequests) {
      expect(vReq(g.request), `${g.name}: ${JSON.stringify(vReq.errors)}`).toBe(true);
      expect(isGetHistoricalResultsBaselineRequest(g.request), g.name).toBe(true);
    }
    expect(golden.rejectedRequests.map((g) => g.name)).toEqual(expect.arrayContaining(["limit-zero", "limit-21", "preparation-key", "client-selected-user"]));
    for (const g of golden.rejectedRequests) {
      expect(vReq(g.request), g.name).toBe(false);
      expect(isGetHistoricalResultsBaselineRequest(g.request), g.name).toBe(false);
    }
  });

  it("valid responses pass schema, predicate and both order rules", () => {
    expect(golden.validResponses.length).toBeGreaterThanOrEqual(3);
    for (const g of golden.validResponses) {
      expect(vRes(g.response), `${g.name}: ${JSON.stringify(vRes.errors)}`).toBe(true);
      expect(isGetHistoricalResultsBaselineResponse(g.response), g.name).toBe(true);
      expect(pageRulesHold(g.response as unknown as GetHistoricalResultsBaselineResponseV1, g.limit), g.name).toBe(true);
    }
  });

  it("rejected responses fail schema AND predicate", () => {
    expect(golden.rejectedResponses.length).toBeGreaterThan(15);
    for (const g of golden.rejectedResponses) {
      expect(vRes(g.response), g.name).toBe(false);
      expect(isGetHistoricalResultsBaselineResponse(g.response), g.name).toBe(false);
    }
  });

  it("orderOnly responses are schema-valid and fail ONLY their order rule (bites)", () => {
    const kinds = { page: 0, record: 0 };
    for (const g of golden.orderOnly) {
      const page = g.response as unknown as GetHistoricalResultsBaselineResponseV1;
      expect(vRes(page), `${g.name}: ${JSON.stringify(vRes.errors)}`).toBe(true);
      expect(isGetHistoricalResultsBaselineResponse(page), g.name).toBe(true);
      if (g.record) {
        kinds.record++;
        expect(hasHistoricalResultsBaselinePageOrder(page, g.limit), g.name).toBe(true);
        expect(page.users.every(hasHistoricalResultsBaselineRecordOrder), g.name).toBe(false);
      } else {
        kinds.page++;
        expect(hasHistoricalResultsBaselinePageOrder(page, g.limit), g.name).toBe(false);
        expect(page.users.every(hasHistoricalResultsBaselineRecordOrder), g.name).toBe(true);
      }
    }
    expect(kinds.page).toBeGreaterThanOrEqual(3);
    expect(kinds.record).toBeGreaterThanOrEqual(3);
  });
});

describe("W9-C assessment.getHistoricalResultsBaseline v1 — (c) the 3-page keyset golden", () => {
  it("three valid pages chained by cursor, ending in null, over >= 4 distinct users incl. an exams:[] user and a user with topics", () => {
    const { pages, limit } = pagesGolden;
    expect(pages).toHaveLength(3);
    const seen: string[] = [];
    let cursor: string | undefined;
    for (const [i, p] of pages.entries()) {
      expect(vReq(p.request), `request ${i}`).toBe(true);
      expect(p.request.limit).toBe(limit);
      expect(p.request.afterUserId, `request ${i} cursor`).toBe(cursor);
      expect(vRes(p.response), `page ${i}: ${JSON.stringify(vRes.errors)}`).toBe(true);
      expect(isGetHistoricalResultsBaselineResponse(p.response), `page ${i}`).toBe(true);
      expect(pageRulesHold(p.response, limit), `page ${i}`).toBe(true);
      for (const u of p.response.users) {
        if (cursor !== undefined) expect(u.userId > cursor, u.userId).toBe(true);
        seen.push(u.userId);
      }
      cursor = p.response.nextAfterUserId ?? undefined;
    }
    expect(pages[2]!.response.nextAfterUserId).toBeNull();
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBeGreaterThanOrEqual(4);
    const users = pages.flatMap((p) => p.response.users);
    expect(users.some((u) => u.exams.length === 0 && u.watermark > 0)).toBe(true);
    expect(users.some((u) => u.exams.some((e) => e.topics.length > 0))).toBe(true);
  });

  it("W9-L's seed users appear with exactly W9-L's live T7 records; the all-deleted user has exams: []; the never-had user is absent", () => {
    const users = new Map(pagesGolden.pages.flatMap((p) => p.response.users).map((u) => [u.userId, u]));
    const deleted = new Set(lSeed.deletions.map((d) => d.examId));
    for (const su of lSeed.users) {
      const u = users.get(su.userId);
      if (!su.import) {
        expect(u, `${su.userId} never had exams: not in exams ∪ exams_stream`).toBeUndefined();
        continue;
      }
      expect(u, su.userId).toBeDefined();
      const expected = lHashes.records.filter((r) => r.userId === su.userId && !deleted.has(r.id));
      expect(u!.exams.map((e) => e.id).sort(), su.userId).toEqual(expected.map((r) => r.id).sort());
      for (const r of expected) {
        const exam = u!.exams.find((e) => e.id === r.id)!;
        expect(assessmentHistoricalRecordCanonicalJson(exam), r.id).toBe(r.canonical);
        expect(computeAssessmentHistoricalRecordHash(exam), r.id).toBe(r.sha256);
      }
    }
  });

  it("recordHashes lists every exam of the pages with its T7 hash (recomputed with Node crypto)", () => {
    const exams = pagesGolden.pages.flatMap((p) => p.response.users.flatMap((u) => u.exams));
    expect(pagesGolden.recordHashes.map((h) => h.id).sort()).toEqual(exams.map((e) => e.id).sort());
    for (const h of pagesGolden.recordHashes) {
      const exam = exams.find((e) => e.id === h.id)!;
      expect(exam.userId, h.id).toBe(h.userId);
      expect(sha256(assessmentHistoricalRecordCanonicalJson(exam)), h.id).toBe(h.sha256);
    }
  });
});

describe("W9-C assessment.getHistoricalResultsBaseline v1 — (d) the T7 canonical hash", () => {
  it("the helper reproduces every W9-L canonical text and hash from the wire form", () => {
    expect(lHashes.records.length).toBeGreaterThanOrEqual(10);
    for (const r of lHashes.records) {
      const exam = wireOf(r.canonical);
      expect(assessmentHistoricalRecordCanonicalJson(exam), r.id).toBe(r.canonical);
      expect(computeAssessmentHistoricalRecordHash(exam), r.id).toBe(r.sha256);
      expect(sha256(r.canonical), r.id).toBe(r.sha256);
    }
  });

  it("stable under subject / topic row order; changes on null -> \"\", a microsecond, a net step and a count", () => {
    const base = wireOf(lHashes.records.find((r) => JSON.parse(r.canonical).subjects.length > 1)!.canonical);
    const h0 = computeAssessmentHistoricalRecordHash(base);
    expect(computeAssessmentHistoricalRecordHash({ ...base, subjects: [...base.subjects].reverse(), topics: [...base.topics].reverse() })).toBe(h0);
    const variants: HistoricalBaselineExamV1[] = [
      { ...base, note: base.note === null ? "" : null },
      { ...base, publisher: base.publisher === null ? "" : null },
      { ...base, updatedAt: base.updatedAt.replace(/(\d)Z$/, (_, d: string) => `${(Number(d) + 1) % 10}Z`) },
      { ...base, subjects: base.subjects.map((s, i) => (i === 0 ? { ...s, net: s.net - 0.25 } : s)) },
      { ...base, subjects: base.subjects.map((s, i) => (i === 0 ? { ...s, blank: s.blank + 1 } : s)) },
      { ...base, name: `${base.name} ` },
    ];
    for (const [i, v] of variants.entries()) expect(computeAssessmentHistoricalRecordHash(v), `variant ${i}`).not.toBe(h0);
  });

  it("refuses a record that is not a valid baseline exam (nothing is defaulted)", () => {
    const base = wireOf(lHashes.records[0]!.canonical);
    expect(() => computeAssessmentHistoricalRecordHash({ ...base, createdAt: "2026-06-07T08:00:00.000Z" })).toThrow(TypeError);
    const withoutNote: Record<string, unknown> = { ...base };
    delete withoutNote.note;
    expect(() => computeAssessmentHistoricalRecordHash(withoutNote as never)).toThrow(TypeError);
  });
});

describe("W9-C assessment.getHistoricalResultsBaseline v1 — (e) encodings, ceilings and the max-size sizing golden", () => {
  it("timestamps are 6-digit `Z` strings; `net` has the assessment.getExamSnapshot domain (JSON number, two decimals)", async () => {
    const exam = schema.$defs.HistoricalBaselineExam!.properties!;
    for (const f of ["createdAt", "updatedAt"]) expect(exam[f]!.pattern, f).toBe("^\\d{4}-\\d{2}-\\d{2}T([01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d\\.\\d{6}Z$");
    const snapshotNet = (JSON.parse(await readFile(path.join(SCHEMA_ROOT, "events/assessment-exam-changed.v1.json"), "utf8")) as typeof schema).$defs
      .AssessmentExamSubjectResult!.properties!.net!;
    const net = schema.$defs.HistoricalBaselineSubjectResult!.properties!.net!;
    expect([net.type, net.minimum, net.maximum, net.multipleOf]).toEqual([snapshotNet.type, snapshotNet.minimum, snapshotNet.maximum, snapshotNet.multipleOf]);
  });

  it("no object of the query names a Preparation key, and the page size is bounded 1..20", () => {
    for (const [name, def] of Object.entries(schema.$defs)) {
      for (const f of Object.keys(def.properties ?? {})) expect(`${name}.${f}`).not.toMatch(/preparation/i);
    }
    const limit = schema.$defs.GetHistoricalResultsBaselineRequest!.properties!.limit!;
    expect([limit.minimum, limit.maximum]).toEqual([1, ASSESSMENT_HISTORICAL_BASELINE_MAX_LIMIT]);
    expect(isGetHistoricalResultsBaselineRequest({ limit: 20 })).toBe(true);
    expect(isGetHistoricalResultsBaselineRequest({ limit: 21 })).toBe(false);
  });

  it("the max-size sizing golden validates and records its exact UTF-8 sizes and record hash", () => {
    const page = maxGolden.response;
    expect(vRes(page), JSON.stringify(vRes.errors)).toBe(true);
    expect(isGetHistoricalResultsBaselineResponse(page)).toBe(true);
    expect(pageRulesHold(page, 1)).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(page), "utf8")).toBe(maxGolden.serializedBytes);
    const exam = page.users[0]!.exams[0]!;
    expect(Buffer.byteLength(JSON.stringify(exam), "utf8")).toBe(maxGolden.recordSerializedBytes);
    expect(sha256(assessmentHistoricalRecordCanonicalJson(exam))).toBe(maxGolden.recordSha256);
    expect([...exam.subjects[0]!.subjectId].length).toBe(128);
    const over = structuredClone(page);
    over.users[0]!.exams[0]!.subjects[0]!.subjectId += "x";
    expect(vRes(over)).toBe(false);
    expect(isGetHistoricalResultsBaselineResponse(over)).toBe(false);
  });
});

describe("W9-C assessment.getHistoricalResultsBaseline v1 — (f) TS mirror parity", () => {
  const parity = (mirror: readonly string[], def: string): string[] => {
    const node = schema.$defs[def]!;
    const declared = Object.keys(node.properties ?? {});
    const out: string[] = [];
    for (const f of declared) if (!mirror.includes(f)) out.push(`schema-only:${f}`);
    for (const f of mirror) if (!declared.includes(f)) out.push(`mirror-only:${f}`);
    if (node.additionalProperties !== false) out.push("schema-object-open");
    return out;
  };

  it("every closed object's field list equals the schema, and the exam carries exactly the T7 members", () => {
    expect(parity(HISTORICAL_BASELINE_REQUEST_FIELDS, "GetHistoricalResultsBaselineRequest")).toEqual([]);
    expect(parity(HISTORICAL_BASELINE_RESPONSE_FIELDS, "GetHistoricalResultsBaselineResponse")).toEqual([]);
    expect(parity(HISTORICAL_BASELINE_USER_FIELDS, "HistoricalBaselineUser")).toEqual([]);
    expect(parity(HISTORICAL_BASELINE_EXAM_FIELDS, "HistoricalBaselineExam")).toEqual([]);
    expect(parity(HISTORICAL_BASELINE_SUBJECT_RESULT_FIELDS, "HistoricalBaselineSubjectResult")).toEqual([]);
    expect(parity(HISTORICAL_BASELINE_TOPIC_RESULT_FIELDS, "HistoricalBaselineTopicResult")).toEqual([]);
    const t7 = Object.keys(JSON.parse(lHashes.records[0]!.canonical)).sort();
    expect([...HISTORICAL_BASELINE_EXAM_FIELDS].sort()).toEqual(t7);
  });

  it("BITE: a dropped and an invented field are both reported", () => {
    const issues = parity([...HISTORICAL_BASELINE_EXAM_FIELDS.slice(1), "preparationId"], "HistoricalBaselineExam");
    expect(issues).toContain("schema-only:id");
    expect(issues).toContain("mirror-only:preparationId");
  });
});
