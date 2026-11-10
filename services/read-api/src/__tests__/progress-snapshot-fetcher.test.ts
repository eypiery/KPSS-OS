/**
 * W4-J-T03 — ProgressSnapshotFetcher: pagination termination, watermark verification and bounded stale retry with backoff,
 * driven by a scripted in-memory client (no network; the client's own behaviour is covered by its W4-F tests).
 */

import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import type { StudySessionSnapshotItem } from "@kpss/contracts";
import { BootstrapInvariantError } from "../bootstrap/types.js";
import { createProgressSnapshotFetcher } from "../bootstrap/progress-snapshot-fetcher.js";
import type { ProgressSnapshotClient, StudySessionSnapshotPageRequest, StudySessionSnapshotPageResult } from "../sources/progress-snapshot-client.js";

const USER = "00000000-0000-4000-8000-0000000e0001";
const item = (n: number) => ({ studySessionId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}` }) as unknown as StudySessionSnapshotItem;
const page = (seq: number, ids: number[], nextCursor: string | null): StudySessionSnapshotPageResult => ({
  outcome: "PAGE",
  userId: USER,
  streamSequence: seq,
  items: ids.map(item) as never,
  nextCursor,
});

function scripted(results: StudySessionSnapshotPageResult[]) {
  const calls: StudySessionSnapshotPageRequest[] = [];
  const client: ProgressSnapshotClient = {
    async fetchStudySessionSnapshotPage(request) {
      calls.push(request);
      const next = results.shift();
      if (!next) throw new Error("script exhausted");
      return next;
    },
  };
  return { client, calls };
}

function make(results: StudySessionSnapshotPageResult[], over: Partial<Parameters<typeof createProgressSnapshotFetcher>[0]> = {}) {
  const delays: number[] = [];
  const s = scripted(results);
  const fetcher = createProgressSnapshotFetcher({ client: s.client, delay: async (ms) => void delays.push(ms), ...over });
  return { ...s, delays, fetcher };
}

describe("pagination", () => {
  it("follows nextCursor byte-for-byte until null and concatenates items in order", async () => {
    const { fetcher, calls } = make([page(5, [1, 2], "c1"), page(5, [3], "c2"), page(5, [4], null)], { pageLimit: 2 });
    const r = await fetcher.fetchSnapshot({ userId: USER.toUpperCase() });
    expect(r).toMatchObject({ status: "complete", userId: USER, attempts: 1, watermark: { stream: USER, streamSequence: 5 } });
    if (r.status !== "complete") throw new Error("unreachable");
    expect(r.items.map((i) => i.studySessionId.slice(-1))).toEqual(["1", "2", "3", "4"]);
    expect(calls.map((c) => c.cursor)).toEqual([undefined, "c1", "c2"]);
    expect(calls.every((c) => c.userId === USER && c.limit === 2)).toBe(true);
  });

  it("an empty learner is a complete, empty snapshot", async () => {
    const r = await make([page(0, [], null)]).fetcher.fetchSnapshot({ userId: USER });
    expect(r).toMatchObject({ status: "complete", items: [], watermark: { streamSequence: 0 } });
  });

  it("fails (never loops) on a repeated cursor, the page bound and a session duplicated across pages", async () => {
    const repeated = await make([page(1, [1], "c"), page(1, [2], "c"), page(1, [3], "c")]).fetcher.fetchSnapshot({ userId: USER });
    expect(repeated).toMatchObject({ status: "failed", code: "SNAPSHOT_UNAVAILABLE" });
    const bounded = await make([page(1, [1], "a"), page(1, [2], "b"), page(1, [3], null)], { maxPages: 2 }).fetcher.fetchSnapshot({ userId: USER });
    expect(bounded).toMatchObject({ status: "failed", code: "SNAPSHOT_UNAVAILABLE" });
    const dup = await make([page(1, [1], "a"), page(1, [1], null)]).fetcher.fetchSnapshot({ userId: USER });
    expect(dup).toMatchObject({ status: "failed", code: "SNAPSHOT_UNAVAILABLE" });
  });

  it("treats any non-page, non-stale client outcome as terminal without retrying", async () => {
    for (const outcome of [{ outcome: "INVALID_CURSOR" }, { outcome: "AUTH_CONFIG_FAILURE", status: 401 }, { outcome: "INVALID_RESPONSE", reason: "invalid_payload" }, { outcome: "UNAVAILABLE", reason: "timeout", attempts: 3 }] as unknown as StudySessionSnapshotPageResult[]) {
      const { fetcher, calls, delays } = make([outcome]);
      expect(await fetcher.fetchSnapshot({ userId: USER })).toMatchObject({ status: "failed", code: "SNAPSHOT_UNAVAILABLE" });
      expect(calls).toHaveLength(1);
      expect(delays).toEqual([]);
    }
  });
});

describe("watermark verification", () => {
  it("restarts from the first page when pages disagree on the stream sequence", async () => {
    const { fetcher, calls } = make([page(5, [1], "c1"), page(6, [2], null), page(6, [1], "d1"), page(6, [2], null)]);
    const r = await fetcher.fetchSnapshot({ userId: USER });
    expect(r).toMatchObject({ status: "complete", attempts: 2, watermark: { streamSequence: 6 } });
    expect(calls.map((c) => c.cursor)).toEqual([undefined, "c1", undefined, "d1"]);
  });

  it("rejects a snapshot below the caller's floor and one that regresses below an earlier observed sequence", async () => {
    const floor = make([page(3, [1], null), page(9, [1], null)]);
    expect(await floor.fetcher.fetchSnapshot({ userId: USER, minimumStreamSequence: 8 })).toMatchObject({ status: "complete", attempts: 2, watermark: { streamSequence: 9 } });

    const regress = make([page(9, [1], "c"), { outcome: "SNAPSHOT_STALE" }, page(7, [1], null), page(9, [1], null)]);
    const r = await regress.fetcher.fetchSnapshot({ userId: USER });
    expect(r).toMatchObject({ status: "complete", attempts: 3, watermark: { streamSequence: 9 } });
  });

  it("a drift restart raises the high-water: a later, lower consistent snapshot is refused as stale", async () => {
    const { fetcher } = make([page(5, [1], "c1"), page(6, [2], null), page(5, [1], null), page(6, [1], null)]);
    expect(await fetcher.fetchSnapshot({ userId: USER })).toMatchObject({ status: "complete", attempts: 3, watermark: { streamSequence: 6 } });
  });

  it("forwards the caller's trace context on every page request", async () => {
    const { fetcher, calls } = make([page(4, [1], "c1"), page(4, [2], null)]);
    await fetcher.fetchSnapshot({ userId: USER, context: { requestId: "r1" } });
    expect(calls).toHaveLength(2);
    expect(calls.every((c) => c.context?.requestId === "r1")).toBe(true);
  });

  it("throws on a caller bug: a non-UUID learner or an invalid floor", async () => {
    const { fetcher } = make([]);
    await expect(fetcher.fetchSnapshot({ userId: "nope" })).rejects.toBeInstanceOf(BootstrapInvariantError);
    await expect(fetcher.fetchSnapshot({ userId: USER, minimumStreamSequence: -1 })).rejects.toBeInstanceOf(BootstrapInvariantError);
  });
});

describe("stale retry", () => {
  it("restarts on the owner's stale signal with exponential backoff and then succeeds", async () => {
    const { fetcher, delays, calls } = make([{ outcome: "SNAPSHOT_STALE" }, { outcome: "SNAPSHOT_STALE" }, page(2, [1], null)], { staleBackoffMs: 100 });
    expect(await fetcher.fetchSnapshot({ userId: USER })).toMatchObject({ status: "complete", attempts: 3 });
    expect(delays).toEqual([100, 200]);
    expect(calls.every((c) => c.cursor === undefined)).toBe(true);
  });

  it("is bounded: after maxStaleRestarts restarts it fails with SNAPSHOT_WATERMARK_DRIFT and returns no partial items", async () => {
    const { fetcher, delays, calls } = make(Array.from({ length: 10 }, () => ({ outcome: "SNAPSHOT_STALE" }) as StudySessionSnapshotPageResult), { maxStaleRestarts: 2, staleBackoffMs: 10 });
    const r = await fetcher.fetchSnapshot({ userId: USER });
    expect(r).toMatchObject({ status: "failed", code: "SNAPSHOT_WATERMARK_DRIFT" });
    expect(calls).toHaveLength(3);
    expect(delays).toEqual([10, 20]);
  });

  it("the backoff doubles on every restart (exponential, not linear)", async () => {
    const stale = { outcome: "SNAPSHOT_STALE" } as StudySessionSnapshotPageResult;
    const { fetcher, delays } = make([stale, stale, stale, page(2, [1], null)], { staleBackoffMs: 100 });
    expect(await fetcher.fetchSnapshot({ userId: USER })).toMatchObject({ status: "complete", attempts: 4 });
    expect(delays).toEqual([100, 200, 400]);
  });

  it("maxPages is inclusive: a snapshot of exactly maxPages pages completes", async () => {
    const { fetcher } = make([page(3, [1], "a"), page(3, [2], null)], { maxPages: 2 });
    expect(await fetcher.fetchSnapshot({ userId: USER })).toMatchObject({ status: "complete", items: [item(1), item(2)] });
  });

  it("maxStaleRestarts: 0 means a single attempt and no delay", async () => {
    const { fetcher, calls, delays } = make([{ outcome: "SNAPSHOT_STALE" }], { maxStaleRestarts: 0 });
    expect(await fetcher.fetchSnapshot({ userId: USER })).toMatchObject({ status: "failed", code: "SNAPSHOT_WATERMARK_DRIFT" });
    expect(calls).toHaveLength(1);
    expect(delays).toEqual([]);
  });

  it("the production default waits before a bounded stale restart", async () => {
    const s = scripted([{ outcome: "SNAPSHOT_STALE" }, page(2, [1], null)]);
    const fetcher = createProgressSnapshotFetcher({ client: s.client, staleBackoffMs: 30 });
    const started = Date.now();
    expect(await fetcher.fetchSnapshot({ userId: USER })).toMatchObject({ status: "complete", attempts: 2 });
    expect(Date.now() - started).toBeGreaterThanOrEqual(20);
  });

  it("rejects invalid options at construction", () => {
    const { client } = scripted([]);
    expect(() => createProgressSnapshotFetcher({ client, maxStaleRestarts: -1 })).toThrow(BootstrapInvariantError);
    expect(() => createProgressSnapshotFetcher({ client, maxPages: 0 })).toThrow(BootstrapInvariantError);
    expect(() => createProgressSnapshotFetcher({ client, maxStaleRestarts: 11 })).toThrow(BootstrapInvariantError);
    expect(() => createProgressSnapshotFetcher({ client, maxStaleRestarts: 10, staleBackoffMs: 5000 })).toThrow(BootstrapInvariantError);
    expect(() => createProgressSnapshotFetcher({ client, maxStaleRestarts: 10, staleBackoffMs: 1 })).not.toThrow();
    for (const pageLimit of [0, 201, 1.5, Number.NaN]) {
      expect(() => createProgressSnapshotFetcher({ client, pageLimit }), String(pageLimit)).toThrow(BootstrapInvariantError);
    }
    expect(() => createProgressSnapshotFetcher({ client, pageLimit: 1 })).not.toThrow();
    expect(() => createProgressSnapshotFetcher({ client, pageLimit: 200 })).not.toThrow();
  });

  it("the default backoff keeps the event loop alive: a one-shot process with no other handle does not exit mid-restart", () => {
    // A child process whose ONLY pending work is the fetcher's own backoff wait. An unref'd timer would let it exit
    // before the restart, printing nothing.
    const here = dirname(fileURLToPath(import.meta.url));
    const fetcherUrl = pathToFileURL(join(here, "..", "bootstrap", "progress-snapshot-fetcher.ts")).href;
    const script = [
      `import { createProgressSnapshotFetcher } from ${JSON.stringify(fetcherUrl)};`,
      `const answers = [{ outcome: "SNAPSHOT_STALE" }, { outcome: "PAGE", userId: "${USER}", streamSequence: 1, items: [], nextCursor: null }];`,
      `const fetcher = createProgressSnapshotFetcher({ client: { fetchStudySessionSnapshotPage: async () => answers.shift() }, staleBackoffMs: 300 });`,
      `const r = await fetcher.fetchSnapshot({ userId: "${USER}" });`,
      `console.log("OUTCOME:" + r.status + ":" + r.attempts);`,
    ].join("\n");
    const out = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { encoding: "utf8", timeout: 30_000 });
    expect(out).toContain("OUTCOME:complete:2");
  }, 40_000);
});
