/**
 * @fileoverview W8-C — the `planner.program-day.state.changed` v1 Planner fact contract (WAVE8_EXECUTION_BRIEF §4 "W8-C",
 * T4, T6, T19, T22). Contract-level proofs through the shared harness (`planner-fact-contract-harness.ts`): registration,
 * golden vectors with Ajv / predicate parity and the row digest, the T22 sweep over every legacy field, closedness and
 * TS mirror parity (with bites), the factory round trip, the max-size golden (<= 8 192 bytes) and the typed generated
 * Java class. The producer is W8-P.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { describe } from "vitest";

import {
  PLANNER_PROGRAM_DAY_STATE_CHANGED_PAYLOAD_FIELDS,
  hasPlannerProgramDayFactRowDigest,
  validatePlannerProgramDayStateChangedEvent,
} from "../planner-program-day-state-changed-events.js";
import { describePlannerFactContract } from "./planner-fact-contract-harness.js";

describe("W8-C planner.program-day.state.changed v1", () => {
  describePlannerFactContract({
    module: "events/planner-program-day-state-changed.v1.json",
    eventType: "planner.program-day.state.changed",
    prefix: "PlannerProgramDayStateChanged",
    golden: "planner.program-day-state-changed.v1",
    payloadFields: PLANNER_PROGRAM_DAY_STATE_CHANGED_PAYLOAD_FIELDS,
    nested: {},
    validate: validatePlannerProgramDayStateChangedEvent,
    hasRowDigest: hasPlannerProgramDayFactRowDigest as (p: never) => boolean,
    producerFile: "services/planner-api/src/events/materialize-planner-program-day-state-changed.ts",
    mustAccept: ["provisioned-live", "sealed-with-notes", "t22-unrepresentable-day-number-83-empty-phase", "imported-sealed-unknown-phase-smallint-min", "rest-day"],
    mustReject: [
      "payload-extra-property-preparation-id",
      "unknown-cause",
      "raw-note-text",
      "phase-33-code-points",
      "day-number-32768",
      "date-five-digit-year",
      "date-infinity-literal",
      "date-bc-literal",
      "closed-at-milliseconds-only",
      "row-sha-uppercase",
    ],
  });
});
