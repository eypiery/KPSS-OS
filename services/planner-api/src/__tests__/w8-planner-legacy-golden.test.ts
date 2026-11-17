/**
 * W8-L (WAVE8_EXECUTION_BRIEF §4 "W8-L") — the legacy Planner characterization golden.
 *
 * `fixtures/w8-planner-legacy-golden.json` was captured from the UNMODIFIED planner-api by the shared capture
 * (`support/legacy-planner-capture.ts`): a scripted scenario (provision, task status incl. a no-op re-set, reconcile
 * both ways, append incl. a dedupe hit, rest day, carryover — remainder, already-carried re-run, `carry_blocked` at
 * count 2, partial carry into a 100-task day and its re-run — seal twice, a post-seal status change (C7), import with
 * an already-sealed day and its no-op re-import, export) whose rows, `planner.day.changed` outbox rows and GET bodies
 * are captured after every step. This file proves the normalized live output equals the golden byte for byte, both now
 * and — unmodified — after W8-P's write-path edits (its `planner.day.changed` output stays byte-unchanged, T4).
 *
 * `LEGACY_PLANNER_NORMALIZATION` is the only normalization; its exact rule list is pinned below. There is no update
 * flag: W8-L alone regenerates the golden (`W8L_REGENERATE_GOLDEN=1` + `writeLegacyPlannerGolden()`).
 */

import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import {
  LEGACY_PLANNER_NORMALIZATION,
  W8L_LEARNERS,
  W8L_STEP_IDS,
  captureLegacyPlannerGoldenText,
  expandLegacyPlannerGolden,
  firstDifference,
  normalizeLegacyPlannerCapture,
  readLegacyPlannerGolden,
  renderLegacyPlannerGolden,
  writeLegacyPlannerGolden,
  type CapturedStep,
  type JsonObject,
  type LegacyPlannerCapture,
} from "./support/legacy-planner-capture.js";

const CAPTURE_TIMEOUT = 240_000;

let fixtureText: string;
let raw: LegacyPlannerCapture;
let rendered: string;

beforeAll(async () => {
  fixtureText = await readLegacyPlannerGolden();
  const first = await captureLegacyPlannerGoldenText();
  raw = first.raw;
  rendered = first.text;
}, CAPTURE_TIMEOUT);

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const step = (capture: LegacyPlannerCapture, id: string): CapturedStep => {
  const s = capture.steps.find((x) => x.id === id);
  if (!s) throw new Error(`no step ${id}`);
  return s;
};
const renderOf = (capture: LegacyPlannerCapture) => renderLegacyPlannerGolden(normalizeLegacyPlannerCapture(capture));

describe("W8-L LEGACY_PLANNER_NORMALIZATION — the exact masked columns and JSON paths", () => {
  it("pins every rule (no path is added without a new W8-L commit)", () => {
    expect(LEGACY_PLANNER_NORMALIZATION).toEqual({
      id: "LEGACY_PLANNER_NORMALIZATION/v1",
      ids: {
        dayAlias: "day:<date>",
        taskAlias: "task:<day date>:<sort_order>:<carry depth>",
        paths: [
          "program_days $.id",
          "tasks $.id",
          "tasks $.program_day_id",
          "tasks $.carried_from_task_id",
          "domain_outbox $.envelope.payload.programDayId",
          "domain_outbox $.envelope.payload.tasks[*].taskId",
          "GET /v1/planner/program $.days[*].id",
          "GET /v1/planner/today $.programDay.id",
          "GET /v1/planner/today $.programDay.tasks[*].id",
          "GET /v1/planner/today $.programDay.tasks[*].programDayId",
          "GET /v1/planner/today $.programDay.tasks[*].carriedFromTaskId",
          "GET /v1/planner/carry-blocked-tasks $.tasks[*].id",
          "GET /v1/internal/planner/days/snapshot $.days[*].programDayId",
          "GET /v1/internal/planner/days/snapshot $.days[*].tasks[*].taskId",
          "GET /v1/planner/export $.days[*].id",
          "GET /v1/planner/export $.days[*].tasks[*].id",
          "GET /v1/planner/export $.days[*].tasks[*].programDayId",
          "GET /v1/planner/export $.days[*].tasks[*].carriedFromTaskId",
          "POST /v1/planner/tasks/:id/status $.id",
          "POST /v1/planner/tasks/:id/status $.programDayId",
          "POST /v1/planner/tasks/:id/status $.carriedFromTaskId",
          "POST /v1/planner/tasks/append $.id",
          "POST /v1/planner/tasks/append $.programDayId",
          "POST /v1/planner/tasks/append $.carriedFromTaskId",
          "POST /v1/planner/tasks/reconcile $.reconciled[*].taskId",
          "call $.target",
          "step $.progressTotals[*].taskId",
        ],
      },
      timestamps: {
        mask: "<ts>",
        paths: [
          "program_days $.closed_at",
          "program_days $.created_at",
          "program_days $.edited_at",
          "program_days $.updated_at",
          "tasks $.completed_at",
          "tasks $.created_at",
          "tasks $.updated_at",
          "domain_outbox $.created_at",
          "domain_outbox $.processed_at",
          "GET /v1/planner/program $.days[*].closedAt",
          "GET /v1/planner/today $.programDay.closedAt",
          "GET /v1/planner/today $.programDay.tasks[*].completedAt",
          "GET /v1/planner/today $.programDay.tasks[*].createdAt",
          "GET /v1/planner/export $.days[*].closedAt",
          "GET /v1/planner/export $.days[*].tasks[*].completedAt",
          "GET /v1/planner/export $.days[*].tasks[*].createdAt",
          "POST /v1/planner/tasks/:id/status $.completedAt",
          "POST /v1/planner/tasks/:id/status $.createdAt",
          "POST /v1/planner/tasks/append $.completedAt",
          "POST /v1/planner/tasks/append $.createdAt",
        ],
        clientSupplied: {
          learner: "B",
          render: "instant in UTC (Date#toISOString); a non-timestamp value fails the capture",
          paths: [
            "program_days $.closed_at",
            "tasks $.completed_at",
            "GET /v1/planner/program $.days[*].closedAt",
            "GET /v1/planner/today $.programDay.closedAt",
            "GET /v1/planner/today $.programDay.tasks[*].completedAt",
            "GET /v1/planner/export $.days[*].closedAt",
            "GET /v1/planner/export $.days[*].tasks[*].completedAt",
          ],
        },
      },
      envelope: {
        eventAlias: "<event:N>",
        eventIdPaths: ["domain_outbox $.event_id", "domain_outbox $.envelope.eventId"],
        occurredAtPaths: ["domain_outbox $.envelope.occurredAt"],
      },
      order: {
        rows: "program_days, tasks by $.id (alias)",
        outbox: "domain_outbox by $.aggregate_id, $.envelope.aggregateVersion",
        tieOrderedArrays: [
          "domain_outbox $.envelope.payload.tasks by sortOrder then taskId",
          "GET /v1/planner/today $.programDay.tasks by sortOrder then id",
          "GET /v1/internal/planner/days/snapshot $.days[*].tasks by sortOrder then taskId",
          "GET /v1/planner/export $.days[*].tasks by sortOrder then id",
        ],
        unorderedArrays: [
          "GET /v1/planner/carry-blocked-tasks $.tasks by id",
          "POST /v1/planner/tasks/reconcile $.reconciled by taskId",
        ],
      },
    });
  });

  it("the golden carries exactly this normalization, these learners and these steps", () => {
    const golden = expandLegacyPlannerGolden(fixtureText);
    expect(golden.normalization).toEqual(LEGACY_PLANNER_NORMALIZATION);
    expect(golden.learners).toEqual(W8L_LEARNERS);
    expect(golden.steps.map((s) => s.id)).toEqual([...W8L_STEP_IDS]);
  });

  it("gates have no update flag: the writer refuses without W8L_REGENERATE_GOLDEN=1", async () => {
    expect(process.env.W8L_REGENERATE_GOLDEN).toBeUndefined();
    await expect(writeLegacyPlannerGolden()).rejects.toThrow(/refused/);
  });
});

describe("W8-L legacy golden — byte equality and determinism", () => {
  it("the normalized live capture equals the golden byte for byte", () => {
    if (rendered !== fixtureText) {
      const where = firstDifference(expandLegacyPlannerGolden(fixtureText), expandLegacyPlannerGolden(rendered));
      expect.fail(`legacy planner output drifted from the W8-L golden at ${where ?? "(formatting)"}`);
    }
    expect(rendered).toBe(fixtureText);
  });

  it(
    "two full captures in one run normalize to identical bytes",
    async () => {
      const second = await captureLegacyPlannerGoldenText();
      expect(second.text === rendered).toBe(true);
    },
    CAPTURE_TIMEOUT,
  );

  it("the golden is lossless: expanding and re-rendering it reproduces it exactly", () => {
    const expanded = expandLegacyPlannerGolden(fixtureText);
    const { normalization: _normalization, ...capture } = expanded;
    void _normalization;
    expect(renderLegacyPlannerGolden(capture)).toBe(fixtureText);
    expect(firstDifference(capture, normalizeLegacyPlannerCapture(raw))).toBeNull();
  });
});

describe("W8-L normalization — what it masks and what it never masks", () => {
  it("a changed task status does not normalize away", () => {
    const changed = clone(raw);
    const last = step(changed, "S10-export");
    const row = last.rows.tasks.find((t) => t.status === "bekliyor") as JsonObject;
    row.status = "iptal";
    const out = renderOf(changed);
    expect(out).not.toBe(fixtureText);
    expect(firstDifference(expandLegacyPlannerGolden(fixtureText), expandLegacyPlannerGolden(out))).toMatch(/\.status: "bekliyor" vs "iptal"$/);
  });

  it("a changed count does not normalize away", () => {
    const changed = clone(raw);
    const program = step(changed, "S01-provision").reads.A["GET /v1/planner/program"] as JsonObject;
    const day = (program.days as JsonObject[])[0];
    day.tasksCount = (day.tasksCount as number) + 1;
    const out = renderOf(changed);
    expect(out).not.toBe(fixtureText);
    expect(firstDifference(expandLegacyPlannerGolden(fixtureText), expandLegacyPlannerGolden(out))).toMatch(/tasksCount/);
  });

  it("a field outside the pinned path list is not masked (and an unpinned id fails the capture)", () => {
    const changed = clone(raw);
    const program = step(changed, "S01-provision").reads.A["GET /v1/planner/program"] as JsonObject;
    const day = (program.days as JsonObject[])[0];
    day.createdAt = "2026-07-15T08:00:00.123Z"; // a timestamp-shaped field NOT in the list
    const normalized = normalizeLegacyPlannerCapture(changed);
    const out = step(normalized, "S01-provision").reads.A["GET /v1/planner/program"] as JsonObject;
    expect((out.days as JsonObject[])[0].createdAt).toBe("2026-07-15T08:00:00.123Z");
    expect((out.days as JsonObject[])[0].id).toBe("day:2026-07-15");

    const withId = clone(raw);
    const today = step(withId, "S01-provision").reads.A["GET /v1/planner/today"] as JsonObject;
    (today.programDay as JsonObject).unlistedId = randomUUID();
    expect(() => normalizeLegacyPlannerCapture(withId)).toThrow(/unmasked id at .*unlistedId/);
  });

  it("an id that is not a captured row, or two rows with one alias, fail the capture", () => {
    const unknown = clone(raw);
    const program = step(unknown, "S01-provision").reads.A["GET /v1/planner/program"] as JsonObject;
    (program.days as JsonObject[])[0].id = randomUUID();
    expect(() => normalizeLegacyPlannerCapture(unknown)).toThrow(/unknown id/);

    const collision = clone(raw);
    const rows = step(collision, "S01-provision").rows.tasks;
    const twin = clone(rows[0]);
    twin.id = randomUUID();
    rows.push(twin);
    expect(() => normalizeLegacyPlannerCapture(collision)).toThrow(/alias collision/);
  });

  it("a task array out of sort order is reported, never silently re-sorted", () => {
    const changed = clone(raw);
    const today = step(changed, "S01-provision").reads.A["GET /v1/planner/today"] as JsonObject;
    const tasks = (today.programDay as JsonObject).tasks as JsonObject[];
    tasks.reverse();
    expect(() => normalizeLegacyPlannerCapture(changed)).toThrow(/not in sortOrder order/);
  });

  it("learner B's client-supplied import instants are compared, not masked (dropped, shifted or NOW() all fail)", () => {
    const B = W8L_LEARNERS.B;
    const sealedDay = (c: LegacyPlannerCapture) =>
      step(c, "S10-export").rows.program_days.find((d) => d.user_id === B && d.date === "2026-10-05") as JsonObject;
    const doneTask = (c: LegacyPlannerCapture) =>
      step(c, "S10-export").rows.tasks.find((t) => t.user_id === B && t.status === "tamamlandi") as JsonObject;
    const exportB = (c: LegacyPlannerCapture) =>
      (step(c, "S10-export").calls.find((x) => x.label === "export B") as { body: JsonObject }).body;
    const variants: [string, (c: LegacyPlannerCapture) => void, RegExp][] = [
      ["dropped", (c) => void (sealedDay(c).closed_at = null), /closed_at: "2026-10-05T20:59:59\.000Z" vs null$/],
      [
        "shifted",
        (c) => void (doneTask(c).completed_at = "2026-10-05T09:30:01+00:00"),
        /completed_at: "2026-10-05T09:30:00\.000Z" vs "2026-10-05T09:30:01\.000Z"$/,
      ],
      [
        "replaced by NOW()",
        (c) => void (((exportB(c).days as JsonObject[])[0].closedAt = "2026-11-18 01:24:09.308+03")),
        /closedAt: "2026-10-05T20:59:59\.000Z" vs "2026-11-17T22:24:09\.308Z"$/,
      ],
    ];
    for (const [, mutate, diff] of variants) {
      const changed = clone(raw);
      mutate(changed);
      const out = renderOf(changed);
      expect(out).not.toBe(fixtureText);
      expect(firstDifference(expandLegacyPlannerGolden(fixtureText), expandLegacyPlannerGolden(out))).toMatch(diff);
    }

    // The same instant in another session TimeZone normalizes to the same bytes; a non-timestamp fails the capture.
    const otherZone = clone(raw);
    sealedDay(otherZone).closed_at = "2026-10-05T20:59:59+00:00";
    doneTask(otherZone).completed_at = "2026-10-05 09:30:00Z";
    expect(renderOf(otherZone)).toBe(fixtureText);
    const garbage = clone(raw);
    doneTask(garbage).completed_at = "yesterday";
    expect(() => normalizeLegacyPlannerCapture(garbage)).toThrow(/not a timestamptz/);

    // Learner A's DB-stamped values stay masked.
    const aDay = step(normalizeLegacyPlannerCapture(raw), "S10-export").rows.program_days.find(
      (d) => d.user_id === W8L_LEARNERS.A && d.closed_at !== null,
    ) as JsonObject;
    expect(aDay.closed_at).toBe("<ts>");
  });

  it("bite: one perturbed fixture byte fails the comparison", () => {
    const at = fixtureText.indexOf('"status":"bekliyor"');
    expect(at).toBeGreaterThan(0);
    const perturbed = `${fixtureText.slice(0, at)}"status":"bekliyoR"${fixtureText.slice(at + '"status":"bekliyor"'.length)}`;
    expect(perturbed.length).toBe(fixtureText.length);
    expect(perturbed === rendered).toBe(false);
    expect(firstDifference(expandLegacyPlannerGolden(perturbed), expandLegacyPlannerGolden(rendered))).toMatch(/bekliyoR/);
  });
});

describe("W8-L golden — what the legacy behaviour it pins means (read from the golden)", () => {
  const golden = () => expandLegacyPlannerGolden(fixtureText);
  const bodies = (id: string) => step(golden(), id).calls.map((c) => c.body);

  it("records the documented write outcomes", () => {
    expect(bodies("S01-provision")).toEqual([{ status: "provisioned", daysCreated: 82, tasksCreated: 399 }]);
    expect(bodies("S06a-carryover-remainder")).toEqual([{ carriedCount: 4 }]);
    expect(bodies("S06b-carryover-already-carried-rerun")[1]).toEqual({ carriedCount: 1 });
    expect(bodies("S06c-carryover-blocked-at-count-2")).toEqual([{ carriedCount: 9 }]);
    expect(bodies("S06e-carryover-partial-into-100")).toEqual([{ carriedCount: 4 }]);
    expect(bodies("S06f-carryover-partial-rerun")).toEqual([{ carriedCount: 0 }]);
    expect(bodies("S07-seal-day-twice")).toEqual([{ sealed: true }, { sealed: false }]);
    expect(bodies("S09a-import-with-sealed-day")).toEqual([{ daysImported: 2, tasksImported: 4 }]);
    expect(bodies("S09b-reimport-noop")).toEqual([{ daysImported: 0, tasksImported: 0 }]);
  });

  it("import stores the client-supplied closedAt / completedAt verbatim (rows, /program, export)", () => {
    const g = golden();
    const B = W8L_LEARNERS.B;
    for (const id of ["S09a-import-with-sealed-day", "S09b-reimport-noop", "S10-export"]) {
      const s = step(g, id);
      const days = s.rows.program_days.filter((d) => d.user_id === B);
      expect(days.map((d) => [d.id, d.closed_at])).toEqual([
        ["day:2026-10-05", "2026-10-05T20:59:59.000Z"],
        ["day:2026-10-06", null],
      ]);
      const tasks = s.rows.tasks.filter((t) => t.user_id === B);
      expect(tasks.map((t) => [t.id, t.completed_at])).toEqual([
        ["task:2026-10-05:1:0", "2026-10-05T09:30:00.000Z"],
        ["task:2026-10-05:2:0", null],
        ["task:2026-10-06:1:0", null],
        ["task:2026-10-06:2:1", null],
      ]);
      const program = s.reads.B["GET /v1/planner/program"] as JsonObject;
      expect((program.days as JsonObject[]).map((d) => d.closedAt)).toEqual(["2026-10-05T20:59:59.000Z", null]);
    }
    const exportB = (step(g, "S10-export").calls.find((c) => c.label === "export B") as { body: JsonObject }).body;
    const days = exportB.days as JsonObject[];
    expect(days.map((d) => d.closedAt)).toEqual(["2026-10-05T20:59:59.000Z", null]);
    expect((days[0].tasks as JsonObject[]).map((t) => [t.completedAt, t.createdAt])).toEqual([
      ["2026-10-05T09:30:00.000Z", "<ts>"],
      [null, "<ts>"],
    ]);
  });

  it("captures only planner.day.changed outbox rows, and no-op writes emit nothing", () => {
    const g = golden();
    for (const s of g.steps) for (const row of s.outbox) expect(row.event_type).toBe("planner.day.changed");
    const count = (id: string) => step(g, id).outbox.length;
    expect(count("S06f-carryover-partial-rerun")).toBe(count("S06e-carryover-partial-into-100"));
    expect(count("S09b-reimport-noop")).toBe(count("S09a-import-with-sealed-day"));
    expect(count("S07-seal-day-twice")).toBe(count("S06f-carryover-partial-rerun") + 1);
  });

  it("C19: a rest-day child keeps target_questions and gets carry_count 0", () => {
    const tasks = step(golden(), "S05-declare-rest-day").rows.tasks;
    const children = tasks.filter((t) => String(t.id).startsWith("task:2026-07-20:") && String(t.id).endsWith(":1"));
    expect(children).toHaveLength(5);
    for (const child of children) {
      expect(child.carry_count).toBe(0);
      const parent = tasks.find((t) => t.id === child.carried_from_task_id) as JsonObject;
      expect(parent.status).toBe("devredildi");
      expect(child.target_questions).toBe(parent.target_questions);
    }
  });

  it("C7: a post-seal status change is written and emitted for the sealed day", () => {
    const g = golden();
    const before = step(g, "S07-seal-day-twice").outbox.length;
    const after = step(g, "S08-post-seal-set-task-status").outbox;
    expect(after).toHaveLength(before + 1);
    const event = after[after.length - 1].envelope as JsonObject;
    const payload = event.payload as JsonObject;
    expect(payload.programDayId).toBe("day:2026-07-15");
    expect(payload.closed).toBe(true);
  });

  it("the partial carry fills the 100-task day and leaves the rest bekliyor; count-2 tasks are carry_blocked", () => {
    const g = golden();
    const rows = step(g, "S06e-carryover-partial-into-100").rows.tasks;
    expect(rows.filter((t) => t.program_day_id === "day:2026-07-18")).toHaveLength(100);
    const blocked = step(g, "S06e-carryover-partial-into-100").reads.A["GET /v1/planner/carry-blocked-tasks"] as JsonObject;
    expect((blocked.tasks as JsonObject[]).map((t) => t.id)).toEqual([
      "task:2026-07-17:3:2",
      "task:2026-07-17:6:2",
      "task:2026-07-17:7:2",
      "task:2026-07-18:1:2",
      "task:2026-07-18:2:2",
    ]);
  });
});
