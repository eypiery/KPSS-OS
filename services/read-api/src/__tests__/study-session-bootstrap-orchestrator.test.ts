/**
 * W4-J-T04 — StudySessionBootstrapOrchestrator: strict step order, abort-without-attach on every precondition outcome,
 * typed propagation of snapshot / attachment failures, and no business identifier in any failure message. The first suite
 * drives the orchestrator over scripted components; the second composes the REAL T02/T03 components over in-memory owners.
 */

import { describe, expect, it, vi } from "vitest";
import type { StudySessionSnapshotItem } from "@kpss/contracts";
import {
  BOOTSTRAP_FAILURE_CODES,
  BootstrapInvariantError,
  createL4SnapshotAttacher,
  createPreconditionResolver,
  createProgressSnapshotFetcher,
  createStudySessionBootstrapOrchestrator,
  type AccountEligibilityPort,
  type BaselinePreparationPort,
  type L4AttachFunction,
  type L4SnapshotAttachResult,
  type PreconditionResolution,
  type ProgressSnapshotFetchResult,
  type StudySessionBootstrapResult,
} from "../bootstrap/index.js";
import type { ProgressSnapshotClient, StudySessionSnapshotPageResult } from "../sources/progress-snapshot-client.js";

const USER = "00000000-0000-4000-8000-0000000e0001";
const PREP = "00000000-0000-4000-8000-0000000e0002";
const SESSION = "00000000-0000-4000-8000-0000000e0003";
const WATERMARK = { stream: USER, streamSequence: 7 };
const item = (id: string) => ({ studySessionId: id }) as unknown as StudySessionSnapshotItem;

function scripted(opts: {
  precondition?: PreconditionResolution | Error;
  snapshot?: ProgressSnapshotFetchResult | Error;
  attach?: L4SnapshotAttachResult | Error;
}) {
  const order: string[] = [];
  const answer = async <T>(step: string, value: T | Error | undefined): Promise<T> => {
    order.push(step);
    if (value instanceof Error) throw value;
    if (value === undefined) throw new Error(`${step} must not be called`);
    return value;
  };
  const resolve = vi.fn<(userId: string, trace?: unknown) => Promise<PreconditionResolution>>(() => answer("preconditions", opts.precondition));
  const fetchSnapshot = vi.fn<(request: unknown) => Promise<ProgressSnapshotFetchResult>>(() => answer("snapshot", opts.snapshot));
  const attachSnapshot = vi.fn<(payload: unknown) => Promise<L4SnapshotAttachResult>>(() => answer("attach", opts.attach));
  const orchestrator = createStudySessionBootstrapOrchestrator({
    preconditions: { resolve },
    fetcher: { fetchSnapshot } as never,
    attacher: { attachSnapshot } as never,
  });
  return { orchestrator, order, resolve, fetchSnapshot, attachSnapshot };
}

const READY: PreconditionResolution = { status: "ready", userId: USER, preparationId: PREP };
const COMPLETE: ProgressSnapshotFetchResult = { status: "complete", userId: USER, watermark: WATERMARK, items: [item(SESSION)], attempts: 1 };
const ATTACHED: L4SnapshotAttachResult = { status: "attached", userId: USER, watermark: WATERMARK, itemCount: 1, streamState: "LIVE" };

/** A failure message must never name the learner, the preparation or a session. */
function expectNoBusinessIds(result: StudySessionBootstrapResult): void {
  if (result.status !== "failed") throw new Error(`expected a failure, got ${result.status}`);
  expect(BOOTSTRAP_FAILURE_CODES).toContain(result.code);
  for (const id of [USER, PREP, SESSION]) expect(result.message.toLowerCase()).not.toContain(id);
}

describe("StudySessionBootstrapOrchestrator — sequencing over scripted components", () => {
  it("happy path: preconditions → snapshot → attach, in that order, returning the attached outcome", async () => {
    const s = scripted({ precondition: READY, snapshot: COMPLETE, attach: ATTACHED });
    const context = { requestId: "req-1" };
    const result = await s.orchestrator.bootstrapLearner({ userId: USER.toUpperCase(), minimumStreamSequence: 3, context });
    expect(result).toEqual({ status: "attached", userId: USER, preparationId: PREP, watermark: WATERMARK, itemCount: 1, streamState: "LIVE" });
    expect(s.order).toEqual(["preconditions", "snapshot", "attach"]);
    expect(s.resolve).toHaveBeenCalledWith(USER, context);
    expect(s.fetchSnapshot).toHaveBeenCalledWith({ userId: USER, minimumStreamSequence: 3, context });
    expect(s.attachSnapshot).toHaveBeenCalledWith({ userId: USER, preparationId: PREP, watermark: WATERMARK, items: COMPLETE.status === "complete" ? COMPLETE.items : [] });
  });

  it("omits optional snapshot fields that the caller did not give", async () => {
    const s = scripted({ precondition: READY, snapshot: COMPLETE, attach: ATTACHED });
    await s.orchestrator.bootstrapLearner({ userId: USER });
    expect(s.fetchSnapshot).toHaveBeenCalledWith({ userId: USER });
  });

  it.each([
    ["not_eligible", { status: "ineligible", userId: USER, reason: "not_eligible" }, { status: "skipped_ineligible", userId: USER, reason: "not_eligible" }],
    ["not_established", { status: "ineligible", userId: USER, reason: "not_established" }, { status: "skipped_ineligible", userId: USER, reason: "not_established" }],
    ["no baseline", { status: "no_baseline", userId: USER }, { status: "skipped_no_baseline", userId: USER }],
  ] as const)("precondition abort (%s): returns a skip and never fetches or attaches", async (_label, precondition, expected) => {
    const s = scripted({ precondition });
    expect(await s.orchestrator.bootstrapLearner({ userId: USER })).toEqual(expected);
    expect(s.order).toEqual(["preconditions"]);
  });

  it.each(["ELIGIBILITY_UNAVAILABLE", "BASELINE_UNAVAILABLE"] as const)("precondition failure %s propagates its code and message, nothing else runs", async (code) => {
    const s = scripted({ precondition: { status: "failed", userId: USER, code, message: "baseline query UNAVAILABLE" } });
    const result = await s.orchestrator.bootstrapLearner({ userId: USER });
    expect(result).toEqual({ status: "failed", userId: USER, code, message: "baseline query UNAVAILABLE" });
    expect(s.order).toEqual(["preconditions"]);
  });

  it("watermark retry exhaustion propagates SNAPSHOT_WATERMARK_DRIFT and never attaches", async () => {
    const s = scripted({
      precondition: READY,
      snapshot: { status: "failed", userId: USER, code: "SNAPSHOT_WATERMARK_DRIFT", message: "the snapshot stayed stale after every bounded restart" },
    });
    const result = await s.orchestrator.bootstrapLearner({ userId: USER });
    expect(result).toMatchObject({ status: "failed", code: "SNAPSHOT_WATERMARK_DRIFT" });
    expectNoBusinessIds(result);
    expect(s.order).toEqual(["preconditions", "snapshot"]);
  });

  it("a terminal snapshot failure propagates SNAPSHOT_UNAVAILABLE and never attaches", async () => {
    const s = scripted({ precondition: READY, snapshot: { status: "failed", userId: USER, code: "SNAPSHOT_UNAVAILABLE", message: "snapshot page unavailable: UNAVAILABLE" } });
    expect(await s.orchestrator.bootstrapLearner({ userId: USER })).toMatchObject({ status: "failed", code: "SNAPSHOT_UNAVAILABLE" });
    expect(s.order).toEqual(["preconditions", "snapshot"]);
  });

  it("an attachment rollback propagates ATTACHMENT_FAILED with the attacher's sanitized message", async () => {
    const s = scripted({ precondition: READY, snapshot: COMPLETE, attach: { status: "failed", userId: USER, code: "ATTACHMENT_FAILED", message: "L4 attachment failed (PostgresError)" } });
    const result = await s.orchestrator.bootstrapLearner({ userId: USER });
    expect(result).toEqual({ status: "failed", userId: USER, code: "ATTACHMENT_FAILED", message: "L4 attachment failed (PostgresError)" });
    expectNoBusinessIds(result);
  });

  it("a fenced (purged) learner is reported as skipped_fenced, not as attached", async () => {
    const s = scripted({ precondition: READY, snapshot: COMPLETE, attach: { status: "fenced", userId: USER } });
    expect(await s.orchestrator.bootstrapLearner({ userId: USER })).toEqual({ status: "skipped_fenced", userId: USER, preparationId: PREP });
  });

  it.each([
    ["preconditions", { precondition: new TypeError(`boom ${USER}`) }, "ELIGIBILITY_UNAVAILABLE", ["preconditions"]],
    ["snapshot", { precondition: READY, snapshot: new RangeError(`boom ${SESSION}`) }, "SNAPSHOT_UNAVAILABLE", ["preconditions", "snapshot"]],
    ["attach", { precondition: READY, snapshot: COMPLETE, attach: new Error(`boom ${PREP}`) }, "ATTACHMENT_FAILED", ["preconditions", "snapshot", "attach"]],
  ] as const)("an unexpected throw in %s becomes a typed failure carrying only the error class name", async (_stage, opts, code, order) => {
    const s = scripted(opts);
    const result = await s.orchestrator.bootstrapLearner({ userId: USER });
    expect(result).toMatchObject({ status: "failed", userId: USER, code });
    expectNoBusinessIds(result);
    expect(result.status === "failed" && result.message).not.toContain("boom");
    expect(s.order).toEqual(order);
  });

  it("passes a quarantined post-drain stream state through instead of reporting LIVE", async () => {
    const s = scripted({ precondition: READY, snapshot: COMPLETE, attach: { ...ATTACHED, streamState: "QUARANTINED" } as L4SnapshotAttachResult });
    expect(await s.orchestrator.bootstrapLearner({ userId: USER })).toMatchObject({ status: "attached", streamState: "QUARANTINED" });
  });

  it.each([-1, 1.5, Number.NaN])("refuses an invalid minimumStreamSequence %j before asking any owner", async (minimumStreamSequence) => {
    const s = scripted({ precondition: READY });
    await expect(s.orchestrator.bootstrapLearner({ userId: USER, minimumStreamSequence })).rejects.toBeInstanceOf(BootstrapInvariantError);
    expect(s.order).toEqual([]);
  });

  it.each(["", "not-a-uuid", `${USER}x`, `x${USER}`, 42])("refuses a malformed learner id %j before asking any owner", async (userId) => {
    const s = scripted({ precondition: READY });
    await expect(s.orchestrator.bootstrapLearner({ userId: userId as string })).rejects.toBeInstanceOf(BootstrapInvariantError);
    expect(s.order).toEqual([]);
  });
});

describe("StudySessionBootstrapOrchestrator — composed with the real T02/T03 components", () => {
  const page = (seq: number, ids: string[], nextCursor: string | null): StudySessionSnapshotPageResult => ({
    outcome: "PAGE",
    userId: USER,
    streamSequence: seq,
    items: ids.map(item) as never,
    nextCursor,
  });

  function compose(opts: { eligibility: Awaited<ReturnType<AccountEligibilityPort["check"]>>; pages: StudySessionSnapshotPageResult[]; attach?: L4AttachFunction }) {
    const baseline: BaselinePreparationPort = { resolve: vi.fn(async () => ({ outcome: "SUCCESS" as const, preparationId: PREP })) };
    const client: ProgressSnapshotClient = {
      fetchStudySessionSnapshotPage: vi.fn(async () => {
        const next = opts.pages.shift();
        if (!next) throw new Error("script exhausted");
        return next;
      }),
    };
    const attach = vi.fn<L4AttachFunction>(opts.attach ?? (async () => ({ outcome: "ATTACHED", watermark: 0, appliedThrough: 0, drained: 0, streamState: "LIVE", blockedBy: null }) as never));
    const orchestrator = createStudySessionBootstrapOrchestrator({
      preconditions: createPreconditionResolver({ eligibility: { check: vi.fn(async () => opts.eligibility) }, baseline }),
      fetcher: createProgressSnapshotFetcher({ client, maxStaleRestarts: 1, delay: async () => undefined }),
      attacher: createL4SnapshotAttacher({
        sql: {} as never,
        projection: {} as never,
        sourceName: "progress",
        bootstrapMode: {} as never,
        retry: {} as never,
        attach,
      }),
    });
    return { orchestrator, client, attach, baseline };
  }

  it("assembles every page and hands ONE all-items attachment to L4 at the snapshot watermark", async () => {
    const c = compose({ eligibility: { outcome: "ELIGIBLE" }, pages: [page(9, [SESSION], "c1"), page(9, ["00000000-0000-4000-8000-0000000e0004"], null)] });
    const result = await c.orchestrator.bootstrapLearner({ userId: USER, context: { requestId: "trace-1" } });
    expect(c.client.fetchStudySessionSnapshotPage).toHaveBeenCalledTimes(2);
    expect(vi.mocked(c.client.fetchStudySessionSnapshotPage).mock.calls.every(([req]) => req.context?.requestId === "trace-1")).toBe(true);
    expect(result).toEqual({ status: "attached", userId: USER, preparationId: PREP, watermark: { stream: USER, streamSequence: 9 }, itemCount: 2, streamState: "LIVE" });
    expect(c.attach).toHaveBeenCalledTimes(1);
    expect(c.attach.mock.calls[0][1]).toMatchObject({ userId: USER, sourceStream: USER, watermark: 9 });
  });

  it("an ineligible learner reaches neither the baseline owner, the snapshot owner nor L4", async () => {
    const c = compose({ eligibility: { outcome: "NOT_ELIGIBLE" }, pages: [] });
    expect(await c.orchestrator.bootstrapLearner({ userId: USER })).toEqual({ status: "skipped_ineligible", userId: USER, reason: "not_eligible" });
    expect(c.baseline.resolve).not.toHaveBeenCalled();
    expect(c.client.fetchStudySessionSnapshotPage).not.toHaveBeenCalled();
    expect(c.attach).not.toHaveBeenCalled();
  });

  it("drifting pages exhaust the bounded restarts and nothing is written", async () => {
    const c = compose({ eligibility: { outcome: "ELIGIBLE" }, pages: [page(9, [SESSION], "c1"), page(10, [], null), page(11, [SESSION], "c2"), page(12, [], null)] });
    const result = await c.orchestrator.bootstrapLearner({ userId: USER });
    expect(result).toMatchObject({ status: "failed", code: "SNAPSHOT_WATERMARK_DRIFT" });
    expectNoBusinessIds(result);
    expect(c.attach).not.toHaveBeenCalled();
  });

  it("an L4 transaction that throws is rolled back and surfaces as ATTACHMENT_FAILED without the raw error text", async () => {
    const c = compose({
      eligibility: { outcome: "ELIGIBLE" },
      pages: [page(9, [SESSION], null)],
      attach: async () => {
        throw new Error(`duplicate key for ${USER}`);
      },
    });
    const result = await c.orchestrator.bootstrapLearner({ userId: USER });
    expect(result).toEqual({ status: "failed", userId: USER, code: "ATTACHMENT_FAILED", message: "L4 attachment failed (Error)" });
    expectNoBusinessIds(result);
  });
});
