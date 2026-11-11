/**
 * W4-K — runProjectionLoop over scripted duties and a virtual clock: idle / failure sleeps, immediate re-pass when work
 * was found, the bootstrap sweep cadence, per-learner capped backoff (no starvation, no hammering) and prompt shutdown.
 * W4-L — the sweep covers a LIST of bootstrap targets (one per source): the single-target suites below run through a
 * one-target list unchanged, and the multi-source suite proves backoff keyed by source + learner, interleaving, rotation and
 * per-target failure isolation.
 * W4-M — the runtime binds THREE sources: the rotation is proven over three targets, and the exams binding is pinned.
 * W4-N — the runtime binds FIVE sources: the rotation is proven over five targets, and the review-item and insight bindings
 * are pinned.
 */

import { describe, expect, it } from "vitest";
import { abortableSleep, runProjectionLoop, type BootstrapTarget, type ConsumePassResult, type ProjectionRunnerOptions } from "../runtime/projection-runner.js";
import type { StudySessionBootstrapResult } from "../bootstrap/index.js";
import { studySessionsSourceBinding, STUDY_SESSIONS_SOURCE_NAME, LEARNER_HOME_PROJECTION } from "../projection/study-session-source.js";
import { plannerDaysSourceBinding, PLANNER_DAYS_SOURCE_NAME } from "../projection/planner-days-source.js";
import { assessmentExamsSourceBinding, ASSESSMENT_EXAMS_SOURCE_NAME } from "../projection/assessment-exams-source.js";
import { progressReviewItemsSourceBinding, PROGRESS_REVIEW_ITEMS_SOURCE_NAME } from "../projection/progress-review-items-source.js";
import { analyticsInsightsSourceBinding, ANALYTICS_INSIGHTS_SOURCE_NAME } from "../projection/analytics-insights-source.js";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const EMPTY: ConsumePassResult = { fetched: 0, acked: 0, byOutcome: {} };
const attached = (userId: string): StudySessionBootstrapResult => ({ status: "attached", userId, preparationId: "p", watermark: { stream: userId, streamSequence: 1 }, itemCount: 0, streamState: "LIVE" });
const failed = (userId: string): StudySessionBootstrapResult => ({ status: "failed", userId, code: "SNAPSHOT_UNAVAILABLE", message: "m" });

type SingleTargetDuties = Pick<BootstrapTarget, "listWarmingLearners" | "bootstrapLearner">;

/**
 * A loop driven by a virtual clock: every sleep advances time, and the run stops after `maxSteps` consume passes. The
 * single-target duties (`listWarmingLearners` / `bootstrapLearner`) become ONE bootstrap target unless `bootstrapTargets` is
 * given explicitly.
 */
function harness(over: Partial<ProjectionRunnerOptions> & Partial<SingleTargetDuties> & { passes?: ConsumePassResult[]; warming?: () => string[]; maxSteps?: number } = {}) {
  let clock = 0;
  const sleeps: number[] = [];
  const bootstraps: Array<{ at: number; userId: string }> = [];
  const controller = new AbortController();
  const passes = [...(over.passes ?? [])];
  let steps = 0;
  const { listWarmingLearners, bootstrapLearner, ...runnerOver } = over;
  const target: BootstrapTarget = {
    source: STUDY_SESSIONS_SOURCE_NAME,
    // honours the real contract: oldest-first, skipping `exclude`, at most `limit`
    listWarmingLearners: listWarmingLearners ?? (async (limit, exclude) => (over.warming ? over.warming() : []).filter((u) => !exclude.includes(u)).slice(0, limit)),
    bootstrapLearner:
      bootstrapLearner ??
      (async (userId) => {
        bootstraps.push({ at: clock, userId });
        return attached(userId);
      }),
  };
  const options: ProjectionRunnerOptions = {
    signal: controller.signal,
    now: () => clock,
    // like the real abortableSleep: an aborted signal returns at once without waiting
    sleep: async (ms, signal) => {
      if (signal.aborted) return;
      sleeps.push(ms);
      clock += ms;
    },
    consume: async () => {
      steps += 1;
      if (steps >= (over.maxSteps ?? 10)) controller.abort();
      clock += 1;
      return passes.shift() ?? EMPTY;
    },
    bootstrapTargets: [target],
    ...runnerOver,
  };
  return { options, sleeps, bootstraps, controller, run: () => runProjectionLoop(options), clock: () => clock };
}

describe("consume pacing", () => {
  it("sleeps idleSleepMs after an empty pass and re-passes at once after a pass that found work", async () => {
    const h = harness({ passes: [{ fetched: 3, acked: 3, byOutcome: { APPLIED: 3 } }, EMPTY, EMPTY], maxSteps: 3, idleSleepMs: 7 });
    const summary = await h.run();
    expect(summary).toMatchObject({ passes: 3, fetched: 3, acked: 3, consumeFailures: 0 });
    expect(h.sleeps).toEqual([7]); // none after the productive pass, one after the empty one, none once aborted
  });

  it("a throwing pass is counted and followed by failureSleepMs, and the loop keeps going", async () => {
    let n = 0;
    const h = harness({
      maxSteps: 3,
      failureSleepMs: 11,
      idleSleepMs: 3,
      consume: async () => {
        n += 1;
        if (n === 3) h.controller.abort();
        if (n === 1) throw new TypeError("boom");
        return EMPTY;
      },
    });
    const summary = await h.run();
    expect(summary).toMatchObject({ passes: 2, consumeFailures: 1 });
    expect(h.sleeps[0]).toBe(11);
  });

  it("stops promptly when aborted: no further pass, sweep or sleep", async () => {
    const h = harness({ maxSteps: 1 });
    const summary = await h.run();
    expect(summary.passes).toBe(1);
    expect(h.sleeps).toEqual([]); // an aborted run does not sleep after its last pass
  });

  it("rejects non-positive pacing options", async () => {
    for (const bad of [{ idleSleepMs: 0 }, { failureSleepMs: -1 }, { bootstrapBatch: 1.5 }, { learnerRetryBaseMs: 0 }]) {
      await expect(harness(bad).run(), JSON.stringify(bad)).rejects.toBeInstanceOf(RangeError);
    }
  });
});

describe("bootstrap sweep", () => {
  it("sweeps at most once per bootstrapIntervalMs, on the first iteration and then on cadence", async () => {
    let lists = 0;
    const h = harness({ maxSteps: 8, idleSleepMs: 10, bootstrapIntervalMs: 25, listWarmingLearners: async () => (lists++, []) });
    await h.run();
    // each iteration costs 11 virtual ms (1 pass + 10 idle): sweeps at t=0, t=33 (first ≥25) and t=66 (first ≥58)
    expect(lists).toBe(3);
  });

  it("bootstraps a bounded batch of the waiting learners per sweep", async () => {
    const many = Array.from({ length: 10 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const h = harness({ maxSteps: 1, bootstrapBatch: 3, warming: () => many });
    await h.run();
    expect(h.bootstraps.map((b) => b.userId)).toEqual(many.slice(0, 3));
  });

  it("a learner whose bootstrap did not attach backs off exponentially (capped) and does not starve the others", async () => {
    const warming = [A, B];
    const h = harness({
      maxSteps: 400,
      idleSleepMs: 10,
      bootstrapIntervalMs: 1,
      learnerRetryBaseMs: 100,
      learnerRetryMaxMs: 400,
      warming: () => [...warming],
      bootstrapLearner: async (userId) => {
        h.bootstraps.push({ at: h.clock(), userId });
        if (userId === B) {
          warming.splice(warming.indexOf(B), 1); // B attaches and leaves the warming set
          return attached(userId);
        }
        return failed(userId);
      },
    });
    const summary = await h.run();
    const aTimes = h.bootstraps.filter((b) => b.userId === A).map((b) => b.at);
    const gaps = aTimes.slice(1).map((t, i) => t - aTimes[i]);
    // A retries after ≥100, ≥200, then capped at ≥400 — never sooner
    expect(gaps[0]).toBeGreaterThanOrEqual(100);
    expect(gaps[1]).toBeGreaterThanOrEqual(200);
    expect(gaps.slice(2).every((g) => g >= 400)).toBe(true);
    expect(gaps.every((g) => g < 400 + 2 * 11)).toBe(true); // …and not starved beyond its due time + one cadence step
    // B, behind A in the list, was not starved by A's failures
    expect(h.bootstraps.filter((b) => b.userId === B)).toHaveLength(1);
    expect(summary).toMatchObject({ bootstrapped: 1 });
    expect(summary.bootstrapNotAttached).toBe(aTimes.length);
  });

  it("a throwing bootstrap is counted as a failure and backed off like a non-attached one", async () => {
    let calls = 0;
    const h = harness({
      maxSteps: 5,
      idleSleepMs: 10,
      bootstrapIntervalMs: 1,
      learnerRetryBaseMs: 1_000,
      warming: () => [A],
      bootstrapLearner: async () => {
        calls += 1;
        throw new Error("owner exploded");
      },
    });
    const summary = await h.run();
    expect(calls).toBe(1);
    expect(summary.bootstrapFailures).toBe(1);
  });

  it("a sweep that throws while listing does not stop consumption", async () => {
    const h = harness({ maxSteps: 3, listWarmingLearners: async () => Promise.reject(new Error("db down")) });
    const summary = await h.run();
    expect(summary.passes).toBe(3);
    expect(summary.sweeps).toBeGreaterThanOrEqual(1);
  });
});

describe("bootstrap sweep — fairness, budget and shutdown", () => {
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  it("a large block of permanently failing learners at the head never starves a learner behind it", async () => {
    const stuck = Array.from({ length: 100 }, (_, i) => uuid(i + 1)); // oldest-waiting, never attach
    const fresh = uuid(999); // behind all of them
    const warming = [...stuck, fresh];
    const h = harness({
      maxSteps: 30,
      idleSleepMs: 10,
      bootstrapIntervalMs: 1,
      bootstrapBatch: 20,
      learnerRetryBaseMs: 60_000,
      warming: () => [...warming],
      bootstrapLearner: async (userId) => {
        h.bootstraps.push({ at: h.clock(), userId });
        if (userId === fresh) {
          warming.splice(warming.indexOf(fresh), 1);
          return attached(userId);
        }
        return failed(userId);
      },
    });
    const summary = await h.run();
    expect(h.bootstraps.some((b) => b.userId === fresh)).toBe(true);
    expect(summary.bootstrapped).toBe(1);
    // and no stuck learner was retried inside its backoff
    const perStuck = new Map<string, number>();
    for (const b of h.bootstraps) if (b.userId !== fresh) perStuck.set(b.userId, (perStuck.get(b.userId) ?? 0) + 1);
    expect(Math.max(...perStuck.values())).toBe(1);
  });

  it("a sweep stops starting learners once its budget is spent, and the next sweep starts only after the interval", async () => {
    const many = Array.from({ length: 10 }, (_, i) => uuid(i + 1));
    let consumesBetween = 0;
    const order: string[] = [];
    const h = harness({
      maxSteps: 3,
      idleSleepMs: 10,
      bootstrapIntervalMs: 100,
      sweepBudgetMs: 25,
      warming: () => many,
      consume: async () => {
        order.push("consume");
        consumesBetween += 1;
        if (consumesBetween >= 3) h.controller.abort();
        return EMPTY;
      },
      bootstrapLearner: async (userId) => {
        order.push("bootstrap");
        h.bootstraps.push({ at: h.clock(), userId });
        void h.options.sleep?.(10, new AbortController().signal); // each owner round-trip costs 10 virtual ms
        return failed(userId);
      },
    });
    await h.run();
    // 0,10,20 started (< 25ms spent); the 4th would start at 30 ≥ budget → stopped; consumption follows at once
    expect(h.bootstraps).toHaveLength(3);
    expect(order.slice(0, 4)).toEqual(["bootstrap", "bootstrap", "bootstrap", "consume"]);
  });

  it("never retries a backing-off learner early, even if the listing returns it (past the exclusion cap)", async () => {
    let calls = 0;
    const h = harness({
      maxSteps: 30,
      idleSleepMs: 10,
      bootstrapIntervalMs: 1,
      learnerRetryBaseMs: 10_000,
      listWarmingLearners: async () => [A], // ignores `exclude`, like an overflowing exclusion list would
      bootstrapLearner: async (userId) => {
        calls += 1;
        return failed(userId);
      },
    });
    await h.run();
    expect(calls).toBe(1);
  });

  it("every sweep makes progress: the first learner starts even if listing alone spent the budget", async () => {
    const h = harness({
      maxSteps: 1,
      sweepBudgetMs: 5,
      warming: () => [A, B],
      listWarmingLearners: async (limit, exclude) => {
        void h.options.sleep?.(50, new AbortController().signal); // a slow listing: 50ms ≫ the 5ms budget
        return [A, B].filter((u) => !exclude.includes(u)).slice(0, limit);
      },
    });
    await h.run();
    expect(h.bootstraps.map((b) => b.userId)).toEqual([A]);
  });

  it("a learner that left WARMING is forgotten: if it comes back, its backoff starts again from the base delay", async () => {
    const warming = [A];
    let calls = 0;
    const h = harness({
      maxSteps: 40,
      idleSleepMs: 10,
      bootstrapIntervalMs: 1,
      learnerRetryBaseMs: 30,
      learnerRetryMaxMs: 10_000,
      warming: () => [...warming],
      bootstrapLearner: async (userId) => {
        calls += 1;
        h.bootstraps.push({ at: h.clock(), userId });
        if (calls === 1) warming.length = 0; // after its first failure A leaves WARMING (e.g. attached elsewhere)
        if (calls >= 3) warming.length = 0;
        return calls >= 3 ? attached(userId) : failed(userId);
      },
    });
    // A comes back well after its first backoff expired (so a sweep has seen it missing and pruned it)
    const original = h.options.consume;
    let step = 0;
    (h.options as { consume: typeof original }).consume = async () => {
      step += 1;
      if (step === 8) warming.push(A);
      return original();
    };
    await h.run();
    expect(calls).toBe(3);
    const [, second, third] = h.bootstraps.map((b) => b.at);
    // pruned → the failure count restarted, so the retry after the 2nd failure waits the BASE 30ms, not a doubled 60ms
    expect(third - second).toBeGreaterThanOrEqual(30);
    expect(third - second).toBeLessThan(60);
  });

  it("an abort during a sweep stops it after the in-flight learner", async () => {
    const h = harness({
      maxSteps: 50,
      warming: () => [A, B, "00000000-0000-4000-8000-00000000000c"],
      bootstrapLearner: async (userId) => {
        h.bootstraps.push({ at: h.clock(), userId });
        h.controller.abort();
        return attached(userId);
      },
    });
    const summary = await h.run();
    expect(h.bootstraps).toHaveLength(1);
    expect(summary.passes).toBe(0);
  });
});

describe("bootstrap sweep — several sources (W4-L)", () => {
  const S = STUDY_SESSIONS_SOURCE_NAME;
  const P = PLANNER_DAYS_SOURCE_NAME;
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  /** A scripted target: lists `warming()` (honouring `exclude` / `limit`) and records every bootstrap with the clock. */
  function target(source: string, h: () => { clock: () => number }, log: Array<{ source: string; userId: string; at: number }>, opts: { warming: () => string[]; result?: (userId: string) => StudySessionBootstrapResult; list?: BootstrapTarget["listWarmingLearners"] }): BootstrapTarget {
    return {
      source,
      listWarmingLearners: opts.list ?? (async (limit, exclude) => opts.warming().filter((u) => !exclude.includes(u)).slice(0, limit)),
      bootstrapLearner: async (userId) => {
        log.push({ source, userId, at: h().clock() });
        return (opts.result ?? attached)(userId);
      },
    };
  }

  it("rejects an empty target list and duplicate source names", async () => {
    await expect(harness({ bootstrapTargets: [] }).run()).rejects.toBeInstanceOf(RangeError);
    const t: BootstrapTarget = { source: S, listWarmingLearners: async () => [], bootstrapLearner: async (u) => attached(u) };
    await expect(harness({ bootstrapTargets: [t, { ...t }] }).run()).rejects.toBeInstanceOf(RangeError);
    await expect(harness({ bootstrapTargets: [t, { ...t, source: "" }] }).run()).rejects.toBeInstanceOf(RangeError);
  });

  it("every sweep covers every source, and each source's learners go to THAT source's orchestrator", async () => {
    const log: Array<{ source: string; userId: string; at: number }> = [];
    const studyWarming = [A];
    const plannerWarming = [A, B];
    const h: ReturnType<typeof harness> = harness({
      maxSteps: 1,
      bootstrapTargets: [
        target(S, () => h, log, { warming: () => studyWarming }),
        target(P, () => h, log, { warming: () => plannerWarming }),
      ],
    });
    const summary = await h.run();
    expect(log.map((l) => `${l.source}:${l.userId}`).sort()).toEqual([`${P}:${A}`, `${P}:${B}`, `${S}:${A}`].sort());
    expect(summary).toMatchObject({ sweeps: 1, bootstrapped: 3 });
  });

  it("backoff is keyed by source + learner: a learner failing on one source is not delayed on another, and is not retried early on the failing one", async () => {
    const log: Array<{ source: string; userId: string; at: number }> = [];
    const plannerWarming = [A];
    const h: ReturnType<typeof harness> = harness({
      maxSteps: 60,
      idleSleepMs: 10,
      bootstrapIntervalMs: 1,
      learnerRetryBaseMs: 100,
      learnerRetryMaxMs: 400,
      bootstrapTargets: [
        // A never attaches on the study-session source …
        target(S, () => h, log, { warming: () => [A], result: (u) => failed(u) }),
        // … but attaches on the planner source in the very first sweep, then leaves that WARMING set
        target(P, () => h, log, {
          warming: () => plannerWarming,
          result: (u) => {
            plannerWarming.length = 0;
            return attached(u);
          },
        }),
      ],
    });
    const summary = await h.run();
    const planner = log.filter((l) => l.source === P);
    expect(planner).toEqual([{ source: P, userId: A, at: 0 }]); // first sweep, not held back by the study-session failure
    const studyTimes = log.filter((l) => l.source === S).map((l) => l.at);
    const gaps = studyTimes.slice(1).map((t, i) => t - studyTimes[i]);
    expect(studyTimes.length).toBeGreaterThanOrEqual(3);
    expect(gaps[0]).toBeGreaterThanOrEqual(100);
    expect(gaps[1]).toBeGreaterThanOrEqual(200);
    expect(summary.bootstrapped).toBe(1);
  });

  it("interleaves the sources and rotates the leading one, so a tight budget still gives every source a turn", async () => {
    const log: Array<{ source: string; userId: string; at: number }> = [];
    const many = Array.from({ length: 10 }, (_, i) => uuid(i + 1));
    const costly = (source: string): BootstrapTarget => {
      const t = target(source, () => h, log, { warming: () => many, result: (u) => failed(u) });
      return {
        ...t,
        bootstrapLearner: async (u) => {
          const r = await t.bootstrapLearner(u);
          void h.options.sleep?.(30, new AbortController().signal); // each owner round-trip costs 30 virtual ms ≥ the budget
          return r;
        },
      };
    };
    // `costly` reads `h` only when a bootstrap runs, i.e. after this initialisation
    const h: ReturnType<typeof harness> = harness({ maxSteps: 4, idleSleepMs: 10, bootstrapIntervalMs: 1, sweepBudgetMs: 25, learnerRetryBaseMs: 60_000, bootstrapTargets: [costly(S), costly(P)] });
    await h.run();
    // one learner per sweep (the budget stops the second); the leading source alternates sweep by sweep
    expect(log.map((l) => l.source).slice(0, 4)).toEqual([S, P, S, P]);
  });

  it("W4-M: with THREE sources the leading one rotates through all three, so each gets a turn under a tight budget", async () => {
    const E = ASSESSMENT_EXAMS_SOURCE_NAME;
    const log: Array<{ source: string; userId: string; at: number }> = [];
    const many = Array.from({ length: 10 }, (_, i) => uuid(i + 1));
    const costly = (source: string): BootstrapTarget => {
      const t = target(source, () => h, log, { warming: () => many, result: (u) => failed(u) });
      return {
        ...t,
        bootstrapLearner: async (u) => {
          const r = await t.bootstrapLearner(u);
          void h.options.sleep?.(30, new AbortController().signal);
          return r;
        },
      };
    };
    const h: ReturnType<typeof harness> = harness({ maxSteps: 6, idleSleepMs: 10, bootstrapIntervalMs: 1, sweepBudgetMs: 25, learnerRetryBaseMs: 60_000, bootstrapTargets: [costly(S), costly(P), costly(E)] });
    await h.run();
    expect(log.map((l) => l.source).slice(0, 6)).toEqual([S, P, E, S, P, E]);
  });

  it("W4-N: with FIVE sources the leading one rotates through all five, so each gets a turn under a tight budget", async () => {
    const [E, R, I] = [ASSESSMENT_EXAMS_SOURCE_NAME, PROGRESS_REVIEW_ITEMS_SOURCE_NAME, ANALYTICS_INSIGHTS_SOURCE_NAME];
    const log: Array<{ source: string; userId: string; at: number }> = [];
    const many = Array.from({ length: 10 }, (_, i) => uuid(i + 1));
    const costly = (source: string): BootstrapTarget => {
      const t = target(source, () => h, log, { warming: () => many, result: (u) => failed(u) });
      return {
        ...t,
        bootstrapLearner: async (u) => {
          const r = await t.bootstrapLearner(u);
          void h.options.sleep?.(30, new AbortController().signal);
          return r;
        },
      };
    };
    const h: ReturnType<typeof harness> = harness({
      maxSteps: 10,
      idleSleepMs: 10,
      bootstrapIntervalMs: 1,
      sweepBudgetMs: 25,
      learnerRetryBaseMs: 60_000,
      bootstrapTargets: [costly(S), costly(P), costly(E), costly(R), costly(I)],
    });
    await h.run();
    expect(log.map((l) => l.source).slice(0, 10)).toEqual([S, P, E, R, I, S, P, E, R, I]);
  });

  it("a source whose listing throws is skipped for that sweep; the other source is still bootstrapped and consumption goes on", async () => {
    const log: Array<{ source: string; userId: string; at: number }> = [];
    const errors: Array<{ event: string; fields?: Record<string, unknown> }> = [];
    const h: ReturnType<typeof harness> = harness({
      maxSteps: 3,
      logger: { info() {}, warn() {}, error: (event, fields) => errors.push({ event, fields }) },
      bootstrapTargets: [
        target(S, () => h, log, { warming: () => [A], list: async () => Promise.reject(new Error("db down")) }),
        target(P, () => h, log, { warming: () => [B] }),
      ],
    });
    const summary = await h.run();
    expect(log).toEqual([{ source: P, userId: B, at: 0 }]);
    expect(summary.passes).toBe(3);
    expect(errors).toContainEqual({ event: "bootstrap_listing_error", fields: { source: S, error: "Error" } });
    expect(errors.some((e) => e.event === "bootstrap_sweep_error")).toBe(false);
  });

  it("labels a non-attached bootstrap with its (low-cardinality) source, never a learner", async () => {
    const warned: Array<{ event: string; fields?: Record<string, unknown> }> = [];
    const log: Array<{ source: string; userId: string; at: number }> = [];
    const h: ReturnType<typeof harness> = harness({
      maxSteps: 1,
      logger: { info() {}, warn: (event, fields) => warned.push({ event, fields }), error() {} },
      bootstrapTargets: [target(P, () => h, log, { warming: () => [A], result: (u) => failed(u) })],
    });
    await h.run();
    expect(warned).toContainEqual({ event: "bootstrap_not_attached", fields: { source: P, status: "failed", code: "SNAPSHOT_UNAVAILABLE" } });
    expect(JSON.stringify(warned)).not.toContain(A);
  });
});

describe("observability", () => {
  it("logs aggregate projection stats on each sweep; a failing stats query is a warning, never a stop", async () => {
    const logged: Array<{ event: string; fields?: Record<string, unknown> }> = [];
    const logger = { info: (event: string, fields?: Record<string, unknown>) => logged.push({ event, fields }), warn: (event: string) => logged.push({ event }), error: (event: string) => logged.push({ event }) };
    let calls = 0;
    const h = harness({
      maxSteps: 4,
      idleSleepMs: 10,
      bootstrapIntervalMs: 15,
      logger,
      projectionStats: async () => {
        calls += 1;
        if (calls === 2) throw new Error("stats down");
        return { streams: 3, maxSequenceLag: 2 };
      },
    });
    const summary = await h.run();
    expect(summary.passes).toBe(4);
    expect(logged.filter((l) => l.event === "projection_stats")[0]?.fields).toEqual({ streams: 3, maxSequenceLag: 2 });
    // stats follow the sweep cadence exactly (one report per sweep), never every pass
    const reports = logged.filter((l) => l.event === "projection_stats" || l.event === "projection_stats_error").length;
    expect(reports).toBe(summary.sweeps);
    expect(reports).toBeLessThan(summary.passes);
    expect(logged.some((l) => l.event === "projection_stats_error")).toBe(true);
  });
});

describe("abortableSleep", () => {
  it("returns at once on abort and is a no-op for non-positive waits", async () => {
    const c = new AbortController();
    const started = Date.now();
    const pending = abortableSleep(60_000, c.signal);
    c.abort();
    await pending;
    expect(Date.now() - started).toBeLessThan(1_000);
    await abortableSleep(0, new AbortController().signal);
    await abortableSleep(10, c.signal);
  });
});

describe("planner source binding (W4-L)", () => {
  it("binds exactly planner.day.changed v1, SNAPSHOT_REQUIRED, owned by the producer-validated payload.userId, one stream per learner", () => {
    const b = plannerDaysSourceBinding();
    expect(b.sourceName).toBe("planner.days");
    expect(b.sourceName).toBe(PLANNER_DAYS_SOURCE_NAME);
    expect(b.subscription).toEqual({ eventType: "planner.day.changed", contractMajor: 1 });
    expect(b.bootstrapMode).toBe("SNAPSHOT_REQUIRED");
    expect(b.orderingModel).toBe("PRODUCER_SEQUENCE");
    expect(b.userIdOf({ payload: { userId: A } })).toBe(A);
    expect(b.userIdOf({ payload: { userId: 7 } })).toBeNull();
    expect(b.userIdOf({})).toBeNull();
    expect(b.streamOf({ aggregateId: A })).toBe(A);
  });
});

describe("review-item and insight source bindings (W4-N)", () => {
  it("binds exactly review.item.changed v1, SNAPSHOT_REQUIRED, owned by the producer-validated payload.userId (live or tombstone), one stream per learner", () => {
    const b = progressReviewItemsSourceBinding();
    expect(b.sourceName).toBe("progress.review_items");
    expect(b.sourceName).toBe(PROGRESS_REVIEW_ITEMS_SOURCE_NAME);
    expect(b.subscription).toEqual({ eventType: "review.item.changed", contractMajor: 1 });
    expect(b.bootstrapMode).toBe("SNAPSHOT_REQUIRED");
    expect(b.orderingModel).toBe("PRODUCER_SEQUENCE");
    expect(b.userIdOf({ payload: { userId: A, reviewItemId: B, deleted: true } })).toBe(A);
    expect(b.userIdOf({ payload: { userId: 7 } })).toBeNull();
    expect(b.userIdOf({})).toBeNull();
    expect(b.streamOf({ aggregateId: A })).toBe(A);
  });

  it("binds exactly insight.changed v1, SNAPSHOT_REQUIRED, owned by the producer-validated payload.userId, one stream per learner", () => {
    const b = analyticsInsightsSourceBinding();
    expect(b.sourceName).toBe("analytics.insights");
    expect(b.sourceName).toBe(ANALYTICS_INSIGHTS_SOURCE_NAME);
    expect(b.subscription).toEqual({ eventType: "insight.changed", contractMajor: 1 });
    expect(b.bootstrapMode).toBe("SNAPSHOT_REQUIRED");
    expect(b.orderingModel).toBe("PRODUCER_SEQUENCE");
    expect(b.userIdOf({ payload: { userId: B, insightId: A } })).toBe(B);
    expect(b.userIdOf({ payload: { userId: null } })).toBeNull();
    expect(b.userIdOf({})).toBeNull();
    expect(b.streamOf({ aggregateId: B })).toBe(B);
  });

  it("the five source names are distinct (one checkpoint key per source for the same learner stream)", () => {
    const names = [STUDY_SESSIONS_SOURCE_NAME, PLANNER_DAYS_SOURCE_NAME, ASSESSMENT_EXAMS_SOURCE_NAME, PROGRESS_REVIEW_ITEMS_SOURCE_NAME, ANALYTICS_INSIGHTS_SOURCE_NAME];
    expect(new Set(names).size).toBe(5);
    const events = [studySessionsSourceBinding(), plannerDaysSourceBinding(), assessmentExamsSourceBinding(), progressReviewItemsSourceBinding(), analyticsInsightsSourceBinding()].map(
      (b) => b.subscription.eventType,
    );
    expect(new Set(events).size).toBe(5);
  });
});

describe("assessment exams source binding (W4-M)", () => {
  it("binds exactly assessment.exam.changed v1, SNAPSHOT_REQUIRED, owned by the producer-validated payload.userId (live or tombstone), one stream per learner", () => {
    const b = assessmentExamsSourceBinding();
    expect(b.sourceName).toBe("assessment.exams");
    expect(b.sourceName).toBe(ASSESSMENT_EXAMS_SOURCE_NAME);
    expect(b.subscription).toEqual({ eventType: "assessment.exam.changed", contractMajor: 1 });
    expect(b.bootstrapMode).toBe("SNAPSHOT_REQUIRED");
    expect(b.orderingModel).toBe("PRODUCER_SEQUENCE");
    expect(b.userIdOf({ payload: { userId: A, examId: B, deleted: true } })).toBe(A);
    expect(b.userIdOf({ payload: { userId: 7 } })).toBeNull();
    expect(b.userIdOf({})).toBeNull();
    expect(b.streamOf({ aggregateId: A })).toBe(A);
  });
});

describe("study-session source binding", () => {
  it("binds exactly study.session.changed v1, SNAPSHOT_REQUIRED, owned by the producer-validated payload.userId", () => {
    const b = studySessionsSourceBinding();
    expect(b.sourceName).toBe(STUDY_SESSIONS_SOURCE_NAME);
    expect(b.subscription).toEqual({ eventType: "study.session.changed", contractMajor: 1 });
    expect(b.bootstrapMode).toBe("SNAPSHOT_REQUIRED");
    expect(b.userIdOf({ payload: { userId: A } })).toBe(A);
    expect(b.userIdOf({ payload: {} })).toBeNull();
    expect(b.userIdOf({})).toBeNull();
    expect(b.streamOf({ aggregateId: A })).toBe(A);
    expect(LEARNER_HOME_PROJECTION).toEqual({ name: "learner_home", version: 1 });
  });
});
