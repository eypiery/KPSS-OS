/**
 * @fileoverview W8-C — the `planner.task.state.changed` v1 Planner fact contract (WAVE8_EXECUTION_BRIEF §4 "W8-C", T4, T6,
 * T10, T11, T19, T22, C19). The shared harness (`planner-fact-contract-harness.ts`) proves registration, goldens, the T22
 * sweep, closedness, parity, the factory, the max-size golden and the Java types; this file adds the three schema-level
 * couplings of the recorded inputs and the topic-key form, each proven on the schema AND the predicate.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { computeTextDigest } from "../learning-text-digest.js";
import { PLANNER_FACT_CAUSES } from "../planner-program-day-state-changed-events.js";
import {
  PLANNER_TASK_CARRY_INPUT_FIELDS,
  PLANNER_TASK_RECONCILE_INPUT_FIELDS,
  PLANNER_TASK_STATE_CHANGED_PAYLOAD_FIELDS,
  hasPlannerTaskFactRowDigest,
  validatePlannerTaskStateChangedEvent,
} from "../planner-task-state-changed-events.js";
import { describePlannerFactContract } from "./planner-fact-contract-harness.js";

type Json = Record<string, unknown>;

describe("W8-C planner.task.state.changed v1", () => {
  describePlannerFactContract({
    module: "events/planner-task-state-changed.v1.json",
    eventType: "planner.task.state.changed",
    prefix: "PlannerTaskStateChanged",
    golden: "planner.task-state-changed.v1",
    payloadFields: PLANNER_TASK_STATE_CHANGED_PAYLOAD_FIELDS,
    nested: {
      carryInput: { def: "PlannerTaskCarryInput", fields: PLANNER_TASK_CARRY_INPUT_FIELDS },
      reconcileInput: { def: "PlannerTaskReconcileInput", fields: PLANNER_TASK_RECONCILE_INPUT_FIELDS },
    },
    validate: validatePlannerTaskStateChangedEvent,
    hasRowDigest: hasPlannerTaskFactRowDigest as (p: never) => boolean,
    producerFile: "services/planner-api/src/events/materialize-planner-task-state-changed.ts",
    mustAccept: [
      "appended-live",
      "carryover-source-with-carry-input",
      "carryover-child-without-input",
      "rest-day-child-count-reset",
      "reconciled-with-progress-total",
      "oversize-topic-key-as-digest",
      "t22-unrepresentable-empty-codes-smallint-extremes",
    ],
    mustReject: [
      "payload-extra-property-preparation-id",
      "raw-title-text",
      "raw-cancel-note-text",
      "topic-key-and-oversize-both",
      "topic-key-129-code-points",
      "carry-input-on-task-status-set",
      "carry-input-on-rest-day",
      "reconciled-without-input",
      "reconcile-input-on-appended",
      "reconcile-input-on-rest-day",
      "carry-input-extra-property",
    ],
  });

  describe("W8-C planner.task.state.changed v1 — recorded inputs and topic-key couplings (T4, C19), schema AND predicate", () => {
    let validate: ReturnType<Awaited<ReturnType<typeof resolveGraph>>["def"]>;
    let golden: { vectors: Array<{ name: string; envelope: Json }> };
    const vector = (name: string): Json => structuredClone(golden.vectors.find((v) => v.name === name)!.envelope);
    const both = (e: Json): [boolean, boolean] => [validate(e) as boolean, validatePlannerTaskStateChangedEvent(e)];

    beforeAll(async () => {
      validate = (await resolveGraph()).def("events/planner-task-state-changed.v1.json", "PlannerTaskStateChangedEvent");
      golden = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance/planner.task-state-changed.v1.golden.json"), "utf8"));
    });

    it("carryInput is admitted ONLY with cause carryover: every other cause with a carry input is rejected", () => {
      for (const cause of PLANNER_FACT_CAUSES) {
        const e = vector("carryover-source-with-carry-input");
        (e.payload as Json).cause = cause;
        if (cause === "reconciled") (e.payload as Json).reconcileInput = { progressTotal: 1 };
        expect(both(e), cause).toEqual(cause === "carryover" ? [true, true] : [false, false]);
      }
    });

    it("reconcileInput is non-null EXACTLY on a reconciled fact (both directions), and rest_day facts carry no input at all", () => {
      for (const cause of PLANNER_FACT_CAUSES) {
        const withInput = vector("appended-live");
        Object.assign(withInput.payload as Json, { cause, reconcileInput: { progressTotal: 5 } });
        expect(both(withInput), `${cause} + input`).toEqual(cause === "reconciled" ? [true, true] : [false, false]);
        const withoutInput = vector("appended-live");
        Object.assign(withoutInput.payload as Json, { cause, reconcileInput: null });
        expect(both(withoutInput), `${cause} without input`).toEqual(cause === "reconciled" ? [false, false] : [true, true]);
      }
      const rest = vector("rest-day-child-count-reset").payload as Json;
      expect(rest.carryInput).toBeNull();
      expect(rest.reconcileInput).toBeNull();
      expect(rest.carryCount).toBe(0);
    });

    it("topicKey and topicKeyOversize are never both non-null; both null (SQL NULL) and either one alone are valid", () => {
      const e = vector("appended-live");
      const p = e.payload as Json;
      const oversize = computeTextDigest("ç".repeat(129));
      for (const [topicKey, topicKeyOversize, ok] of [
        ["temel-kavramlar", null, true],
        [null, oversize, true],
        [null, null, true],
        ["temel-kavramlar", oversize, false],
      ] as const) {
        Object.assign(p, { topicKey, topicKeyOversize });
        expect(both(e), JSON.stringify([topicKey, topicKeyOversize])).toEqual([ok, ok]);
      }
    });

    it("a carry child carries no input and its carry_count is the source's + 1 (the T11 CARRYOVER link shape)", () => {
      const source = vector("carryover-source-with-carry-input").payload as Json;
      const child = vector("carryover-child-without-input").payload as Json;
      expect(child.carryInput).toBeNull();
      expect(child.carriedFromTaskId).toBe(source.taskId);
      expect(child.carryCount).toBe((source.carryCount as number) + 1);
      expect((source.carryInput as Json).carryCountBefore).toBe(source.carryCount);
    });
  });
});
