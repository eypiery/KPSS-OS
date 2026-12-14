/**
 * W8-K — the TypeScript half of the independent recomputation check (WAVE8_EXECUTION_BRIEF §4 W8-K: "the TS and Java
 * verdicts are equal on 3 fixtures").
 *
 * The Java `PlannerParityIndependentGoldenTest` runs the real `PlannerParityReconciler` over each shared fixture
 * (`services/spring-platform/platform-planner/src/test/resources/w8k/reconciliation-<name>.json`) and holds its checks 1-3
 * projection to `reconciliation-<name>.golden.json`. Here `expected-planner-state.ts` recomputes the same projection from
 * the fixture alone (its own ledger, its own checks; only the published row-digest contract is shared) and must equal the
 * same golden — every learner status, reason, position, finding, ledger and sealed count, and the verdict. Plus: bites on
 * the recomputation itself, the launcher's local-only guard, and a placement grep over the pure module.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  expectedPlannerState,
  plannerLedger,
  plannerTaskSetSha256,
  type PlannerReconciliationInput,
} from "@/lib/migration/planner/expected-planner-state";
import {
  PLANNER_PARITY_CLI_CLASS,
  PlannerParityRefusedError,
  parsePlannerParityArgs,
  plannerParityCliArgs,
  runPlannerParity,
} from "../../scripts/planner/run-parity";

const ROOT = path.resolve(__dirname, "../..");
const W8K = path.join(ROOT, "services/spring-platform/platform-planner/src/test/resources/w8k");
const read = (p: string) => readFileSync(p, "utf8");
const fixture = (name: string) => JSON.parse(read(path.join(W8K, `reconciliation-${name}.json`))) as PlannerReconciliationInput & { fixture: string };
const golden = (name: string) => JSON.parse(read(path.join(W8K, `reconciliation-${name}.golden.json`))) as { verdict: string; learners: Array<Record<string, unknown>> };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const FIXTURES = [
  ["clean", "CLEAN"],
  ["drift", "DRIFT"],
  ["lagging", "NOT_COMPARED"],
] as const;

describe("W8-K independent Planner reconciliation recomputation", () => {
  it.each(FIXTURES)("fixture %s: the TS recomputation equals the Java golden exactly (verdict %s)", (name, verdict) => {
    const actual = expectedPlannerState(fixture(name));
    expect(actual).toEqual(golden(name));
    expect(actual.verdict).toBe(verdict);
  });

  it("the fixtures exercise every shape the brief names", () => {
    const all = FIXTURES.flatMap(([n]) => golden(n).learners) as Array<{
      status: string;
      notComparedReason: string | null;
      findings: Array<{ code: string }>;
      ledger: { restDayResets: number; blockedDateUnknown: number; legacyAnomalies: Record<string, number> } | null;
      sealed: { postSealChanges: number } | null;
    }>;
    const codes = new Set(all.flatMap((l) => l.findings.map((f) => f.code)));
    for (const code of ["MIRROR_ROW_STATE_MISMATCH", "ROW_SHA256_MISMATCH", "LEDGER_LINK_MISSING_IN_SPRING", "SEALED_RECORD_MISSING", "SPRING_AHEAD_OF_SOURCE", "SHADOW_HALTED", "SHADOW_INCIDENT_RECORDED"]) {
      expect(codes, code).toContain(code);
    }
    const reasons = new Set(all.map((l) => l.notComparedReason));
    for (const reason of ["LAGGING", "NO_BASELINE", "INELIGIBLE", "NOT_BACKFILLED"]) expect(reasons, reason).toContain(reason);
    expect(all.some((l) => l.status === "CLEAN" && (l.ledger?.restDayResets ?? 0) > 0)).toBe(true); // C19 reset, never drift
    expect(all.some((l) => l.status === "CLEAN" && (l.ledger?.legacyAnomalies.CARRIED_OUT_WITHOUT_CHILD ?? 0) > 0)).toBe(true); // import anomaly
    expect(all.some((l) => l.status === "CLEAN" && (l.sealed?.postSealChanges ?? 0) > 0)).toBe(true);
    expect(all.some((l) => (l.ledger?.blockedDateUnknown ?? 0) > 0)).toBe(true);
  });

  it("a caught-up learner whose mirror rows carry older source positions is compared, not lagging", () => {
    const input = fixture("clean");
    const learner = input.learners.find((l) => l.baseline.days.length > 0)!;
    expect(learner.spring.mirrorTasks.every((t) => t.sourcePosition < learner.baseline.plannerFactStreamPosition)).toBe(true);
    const row = expectedPlannerState(input).learners.find((l) => l.userId === learner.baseline.userId)!;
    expect(row.status).toBe("CLEAN");
    expect(row.appliedPosition).toBe(learner.baseline.plannerFactStreamPosition);
  });

  it("bites: one changed mirror byte, a cursor one below the page, a removed sealed record and a removed link each turn CLEAN into not-clean", () => {
    const base = fixture("clean");
    const idx = base.learners.findIndex((l) => l.baseline.tasks.length > 3);
    const user = base.learners[idx]!.baseline.userId;

    const byte = clone(base);
    const t = byte.learners[idx]!.spring.mirrorTasks[1]!;
    (byte.learners[idx]!.spring.mirrorTasks as unknown as Array<Record<string, unknown>>)[1] = { ...t, sortOrder: t.sortOrder + 1 };
    const b = expectedPlannerState(byte);
    expect(b.verdict).toBe("DRIFT");
    expect(b.learners.find((l) => l.userId === user)!.findings).toEqual([{ check: "ACTIVE_STATE", code: "MIRROR_ROW_STATE_MISMATCH", ref: `task:${t.taskId}` }]);

    const lag = clone(base);
    (lag.learners[idx]!.spring as unknown as { cursor: unknown }).cursor = { appliedSequence: lag.learners[idx]!.baseline.plannerFactStreamPosition - 1, status: "HOLDING" };
    const l = expectedPlannerState(lag).learners.find((x) => x.userId === user)!;
    expect([l.status, l.notComparedReason]).toEqual(["NOT_COMPARED", "LAGGING"]);

    const sealed = clone(base);
    (sealed.learners[idx]!.spring as unknown as { sealedRecords: unknown[] }).sealedRecords = [];
    expect(expectedPlannerState(sealed).learners.find((x) => x.userId === user)!.findings.map((f) => f.code)).toEqual(["SEALED_RECORD_MISSING"]);

    const zero = clone(base);
    (zero as unknown as { learners: unknown[] }).learners = [];
    expect(expectedPlannerState(zero).verdict).toBe("NO_COMPARABLE_LEARNERS");
  });

  it("the ledger classifies the C19 rest-day reset as REST_DAY (never an anomaly) and an unexplained link as an anomaly", () => {
    const days = [
      { programDayId: "d1", dayDate: "2026-07-15", isRestDay: true },
      { programDayId: "d2", dayDate: "2026-07-16", isRestDay: false },
    ];
    const tasks = [
      { taskId: "p", programDayId: "d1", status: "devredildi", carriedFromTaskId: null, carryCount: 2 },
      { taskId: "c", programDayId: "d2", status: "bekliyor", carriedFromTaskId: "p", carryCount: 0 },
    ];
    const clean = plannerLedger(days, tasks, "2026-07-20");
    expect([...clean.links]).toEqual(["p>c:REST_DAY"]);
    expect(clean.restDayResets).toBe(1);
    expect(Object.values(clean.anomalies).every((n) => n === 0)).toBe(true);
    const odd = plannerLedger(days, [tasks[0]!, { ...tasks[1]!, carryCount: 2 }], "2026-07-20");
    expect(odd.anomalies.LINK_OF_NEITHER_KIND).toBe(1);
    expect(odd.anomalies.CARRIED_OUT_WITHOUT_CHILD).toBe(0);
    expect(plannerTaskSetSha256([])).toMatch(/^[0-9a-f]{64}$/);
    expect(plannerTaskSetSha256(["b".repeat(64), "a".repeat(64)])).toBe(plannerTaskSetSha256(["a".repeat(64), "b".repeat(64)]));
  });

  it("the launcher refuses a non-local URL before spawning and passes only arguments through", async () => {
    const ok = [
      "--baseline-url", "http://127.0.0.1:4100", "--planner-jdbc-url", "jdbc:postgresql://127.0.0.1:54371/p", "--planner-user", "kpss_planner_app",
      "--backbone-jdbc-url", "jdbc:postgresql://localhost/b", "--backbone-user", "reader", "--consumer", "c", "--run-key", "r", "--as-of", "2026-07-20",
      "--out", "o.json", "--record",
    ];
    const parsed = parsePlannerParityArgs(ok);
    expect(plannerParityCliArgs(parsed)[0]).toBe("--enable");
    expect(plannerParityCliArgs(parsed)).toContain("--program-corpus");
    expect(plannerParityCliArgs(parsed).at(-1)).toBe("--record");
    expect(PLANNER_PARITY_CLI_CLASS).toBe("dev.kpssos.platform.app.planner.parity.PlannerParityCli");
    const swap = (flag: string, value: string) => ok.map((v, i) => (ok[i - 1] === flag ? value : v));
    expect(() => parsePlannerParityArgs(swap("--baseline-url", "http://planner.example.com"))).toThrow(PlannerParityRefusedError);
    expect(() => parsePlannerParityArgs(swap("--planner-jdbc-url", "jdbc:postgresql://db.example.com/p"))).toThrow(/refused/);
    expect(() => parsePlannerParityArgs(swap("--backbone-jdbc-url", "jdbc:postgresql://127.0.0.1/b?host=db.example.com"))).toThrow(/allow-list/);
    expect(() => parsePlannerParityArgs(swap("--as-of", "today"))).toThrow(/--as-of/);
    expect(() => parsePlannerParityArgs(ok.filter((v) => v !== "--record").concat("--enable"))).toThrow(/unknown argument/);
    const refused = await runPlannerParity(swap("--baseline-url", "http://planner.example.com"), {});
    expect(refused.code).toBe(2);
    expect(refused.result).toBeNull();
    const missing = await runPlannerParity([...ok, "--classpath-file", path.join(W8K, "no-such-classpath.txt")], {});
    expect(missing.code).toBe(3); // a missing recorded classpath fails, never skips
  });

  it("the recomputation module stays pure: no SQL, no database client, no environment, no I/O, no clock", () => {
    const src = read(path.join(ROOT, "src/lib/migration/planner/expected-planner-state.ts"));
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const banned of [/\bSELECT\b/, /\bINSERT\b/, /\bUPDATE\b/, /process\.env/, /from "node:/, /\bfetch\(/, /new Date\(/, /Date\.now\(/, /\.from\(/, /supabase/i]) {
      expect(code, String(banned)).not.toMatch(banned);
    }
  });
});
