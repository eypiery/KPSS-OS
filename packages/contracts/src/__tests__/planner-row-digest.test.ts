/**
 * @fileoverview W8-C — the shared Planner row digest `planner.row-digest.v1` (WAVE8_EXECUTION_BRIEF §2 T6, §4 "W8-C").
 *
 *   (a) every golden vector: the TS reference reproduces `canonicalJson` byte for byte and `rowSha256` exactly, and both
 *       equal planner-api's own `canonical-json.ts` + Node `crypto` (the producer-side implementation W8-B / W8-P use);
 *   (b) the row-state field lists equal the fact payloads minus `cause` / `rowSha256` (and the task inputs);
 *   (c) the T2 / T19 topic-key forms (inline at <= 128 code points, else null + digest);
 *   (d) bites: any field change, a key-order change of the input (must NOT change the digest) and an inexact row state.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";

import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { PLANNER_PROGRAM_DAY_STATE_CHANGED_PAYLOAD_FIELDS } from "../planner-program-day-state-changed-events.js";
import {
  PLANNER_PROGRAM_DAY_ROW_STATE_FIELDS,
  PLANNER_TASK_ROW_STATE_FIELDS,
  computePlannerProgramDayRowSha256,
  computePlannerTaskRowSha256,
  plannerCanonicalJson,
  plannerTopicKeyForm,
} from "../planner-row-digest.js";
import { PLANNER_TASK_STATE_CHANGED_PAYLOAD_FIELDS } from "../planner-task-state-changed-events.js";

type Json = Record<string, unknown>;
interface RowGolden {
  contract: string;
  contractVersion: number;
  rules: { programDayRowState: string[]; taskRowState: string[] };
  vectors: Array<{ name: string; kind: "programDay" | "task"; rowState: Json; canonicalJson: string; canonicalJsonUtf8Bytes: number; rowSha256: string }>;
  topicKeyForms: Array<{ name: string; raw: string | null; topicKey: string | null; topicKeyOversize: { sha256: string; length: number } | null }>;
}

let golden: RowGolden;
/** planner-api's own canonical JSON (the producer side W8-B / W8-P hash with), loaded at run time, not compiled into this package. */
let plannerApi: { canonicalJsonStringify: (v: unknown) => string; canonicalHash: (v: unknown) => string };
const digestOf = (kind: "programDay" | "task", state: Json): string =>
  kind === "programDay" ? computePlannerProgramDayRowSha256(state as never) : computePlannerTaskRowSha256(state as never);

beforeAll(async () => {
  golden = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance/planner.row-digest.v1.golden.json"), "utf8")) as RowGolden;
  plannerApi = (await import(pathToFileURL(path.join(REPO_ROOT, "services/planner-api/src/events/canonical-json.ts")).href)) as typeof plannerApi;
});

describe("W8-C planner.row-digest.v1 — (a) golden vectors", () => {
  it("covers both row kinds, JSON escapes, non-BMP text, T22 tokens and an oversize topic key", () => {
    expect(golden.contract).toBe("planner.row-digest");
    expect(golden.contractVersion).toBe(1);
    const names = golden.vectors.map((v) => v.name);
    for (const n of ["day-json-escapes-and-non-bmp", "task-json-escapes-and-non-bmp", "day-t22-unrepresentable", "task-oversize-topic-key", "task-rest-day-child"]) {
      expect(names, n).toContain(n);
    }
    expect(golden.vectors.some((v) => v.canonicalJson.includes("\\u0001"))).toBe(true);
    expect(golden.vectors.some((v) => v.canonicalJson.includes("\\\\") && v.canonicalJson.includes('\\"'))).toBe(true);
  });

  it("the TS reference reproduces every canonical JSON byte for byte and every rowSha256 exactly", () => {
    for (const v of golden.vectors) {
      expect(plannerCanonicalJson(v.rowState), v.name).toBe(v.canonicalJson);
      expect(Buffer.byteLength(v.canonicalJson, "utf8"), v.name).toBe(v.canonicalJsonUtf8Bytes);
      expect(digestOf(v.kind, v.rowState), v.name).toBe(v.rowSha256);
    }
  });

  it("planner-api's canonical-json.ts and Node crypto (the producer-side implementation) agree on every vector", () => {
    for (const v of golden.vectors) {
      expect(plannerApi.canonicalJsonStringify(v.rowState), v.name).toBe(v.canonicalJson);
      expect(plannerApi.canonicalHash(v.rowState), v.name).toBe(v.rowSha256);
      expect(createHash("sha256").update(Buffer.from(v.canonicalJson, "utf8")).digest("hex"), v.name).toBe(v.rowSha256);
    }
  });

  it("every row state holds exactly the declared row-state fields", () => {
    for (const v of golden.vectors) {
      const fields = v.kind === "programDay" ? PLANNER_PROGRAM_DAY_ROW_STATE_FIELDS : PLANNER_TASK_ROW_STATE_FIELDS;
      expect(Object.keys(v.rowState).sort(), v.name).toEqual([...fields].sort());
    }
  });
});

describe("W8-C planner.row-digest.v1 — (b) row state = fact payload minus the non-row fields", () => {
  it("day: payload minus {cause, rowSha256}; task: payload minus {cause, rowSha256, carryInput, reconcileInput}", () => {
    const drop = (fields: readonly string[], out: string[]) => fields.filter((f) => !out.includes(f));
    expect(drop(PLANNER_PROGRAM_DAY_STATE_CHANGED_PAYLOAD_FIELDS, ["cause", "rowSha256"])).toEqual([...PLANNER_PROGRAM_DAY_ROW_STATE_FIELDS]);
    expect(drop(PLANNER_TASK_STATE_CHANGED_PAYLOAD_FIELDS, ["cause", "rowSha256", "carryInput", "reconcileInput"])).toEqual([...PLANNER_TASK_ROW_STATE_FIELDS]);
    expect(golden.rules.programDayRowState).toEqual([...PLANNER_PROGRAM_DAY_ROW_STATE_FIELDS]);
    expect(golden.rules.taskRowState).toEqual([...PLANNER_TASK_ROW_STATE_FIELDS]);
  });
});

describe("W8-C planner.row-digest.v1 — (c) the T2 / T19 topic-key form", () => {
  it("inline at <= 128 code points (4-byte code points included), null + TextDigest of the raw UTF-8 bytes above", () => {
    expect(golden.topicKeyForms.length).toBeGreaterThanOrEqual(5);
    for (const f of golden.topicKeyForms) {
      expect(plannerTopicKeyForm(f.raw), f.name).toEqual({ topicKey: f.topicKey, topicKeyOversize: f.topicKeyOversize });
      if (f.topicKeyOversize !== null) {
        const bytes = Buffer.from(f.raw!, "utf8");
        expect(f.topicKeyOversize, f.name).toEqual({ sha256: createHash("sha256").update(bytes).digest("hex"), length: bytes.length });
      }
    }
    expect(plannerTopicKeyForm("𝕏".repeat(128)).topicKey).toBe("𝕏".repeat(128));
    expect(plannerTopicKeyForm("𝕏".repeat(129)).topicKey).toBeNull();
  });
});

describe("W8-C planner.row-digest.v1 — (d) bites", () => {
  it("changing any single field changes the digest; reordering input keys does not", () => {
    for (const v of golden.vectors) {
      for (const field of Object.keys(v.rowState)) {
        const mutated = { ...v.rowState, [field]: v.rowState[field] === null ? "x" : null };
        expect(digestOf(v.kind, mutated), `${v.name}.${field}`).not.toBe(v.rowSha256);
      }
      const reversed = Object.fromEntries(Object.entries(v.rowState).reverse());
      expect(digestOf(v.kind, reversed), v.name).toBe(v.rowSha256);
    }
  });

  it("an inexact row state (an extra column, a missing column, a fact payload) is refused, never silently hashed", () => {
    const day = golden.vectors.find((v) => v.kind === "programDay")!.rowState;
    const task = golden.vectors.find((v) => v.kind === "task")!.rowState;
    expect(() => computePlannerProgramDayRowSha256({ ...day, cause: "sealed" } as never)).toThrow(TypeError);
    const withoutPhase = { ...day };
    delete withoutPhase.phase;
    expect(() => computePlannerProgramDayRowSha256(withoutPhase as never)).toThrow(TypeError);
    expect(() => computePlannerTaskRowSha256({ ...task, carryInput: null } as never)).toThrow(TypeError);
    expect(() => computePlannerTaskRowSha256(day as never)).toThrow(TypeError);
  });
});
