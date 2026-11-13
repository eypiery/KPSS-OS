import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * W5-D1 — pure unit tests of the authoring-op retry wiring (no database; `@/db/client` and `runKeOp` are mocked).
 * The real-PostgreSQL proof (a genuine 40P01 victim retried once, the savepoint / xmin guards) lives in
 * `ke-fact-emission.graph.integration.test.ts`.
 */

vi.mock("@/db/client", () => ({ db: {} }));

const runKeOpMock = vi.fn<(fn: unknown, options: unknown) => Promise<string>>(async () => "result");
vi.mock("@/repositories/knowledge-engine/drizzle/ke-op", () => ({
  runKeOp: (fn: unknown, options: unknown) => runKeOpMock(fn, options),
}));

const { retryKeDeadlockOnce, runKeAuthoringOp } = await import("@/application/ke-authoring-facts");

function pgError(code: string): Error & { code: string } {
  return Object.assign(new Error(`pg ${code}`), { code });
}

describe("retryKeDeadlockOnce", () => {
  it("re-runs the attempt exactly once after a 40P01 deadlock", async () => {
    let calls = 0;
    const result = await retryKeDeadlockOnce(async () => {
      calls += 1;
      if (calls === 1) throw pgError("40P01");
      return "ok";
    });
    expect(result).toBe("ok");
    expect(calls).toBe(2);
  });

  it("finds the SQLSTATE through a wrapping error's cause (DrizzleQueryError shape)", async () => {
    let calls = 0;
    await retryKeDeadlockOnce(async () => {
      calls += 1;
      if (calls === 1) throw new Error("Failed query", { cause: pgError("40P01") });
      return "ok";
    });
    expect(calls).toBe(2);
  });

  it("never retries a second deadlock (one retry only)", async () => {
    let calls = 0;
    await expect(
      retryKeDeadlockOnce(async () => {
        calls += 1;
        throw pgError("40P01");
      }),
    ).rejects.toMatchObject({ code: "40P01" });
    expect(calls).toBe(2);
  });

  it("does not retry any other failure (40001, unique violation, plain errors)", async () => {
    for (const error of [pgError("40001"), pgError("23505"), new Error("boom")]) {
      let calls = 0;
      await expect(
        retryKeDeadlockOnce(async () => {
          calls += 1;
          throw error;
        }),
      ).rejects.toBe(error);
      expect(calls).toBe(1);
    }
  });
});

describe("runKeAuthoringOp retry wiring", () => {
  beforeEach(() => runKeOpMock.mockClear());

  it("a top-level READ COMMITTED op gets the single deadlock retry", async () => {
    await runKeAuthoringOp({ op: "concept.create", input: {}, actor: { role: "author" } }, async () => "x");
    expect(runKeOpMock).toHaveBeenCalledTimes(1);
    expect(runKeOpMock.mock.calls[0][1]).toEqual({ isolation: undefined, retry: retryKeDeadlockOnce });
  });

  it("a SERIALIZABLE op keeps its caller's retry runner (withSerializationRetry), never the deadlock-once runner", async () => {
    const callerRetry = async <R>(attempt: () => Promise<R>): Promise<R> => attempt();
    await runKeAuthoringOp(
      { op: "concept.merge", input: {}, actor: { role: "author" }, isolation: "serializable", retry: callerRetry },
      async () => "x",
    );
    expect(runKeOpMock.mock.calls[0][1]).toEqual({ isolation: "serializable", retry: callerRetry });
  });

  it("a SERIALIZABLE op without a caller retry gets no implicit retry", async () => {
    await runKeAuthoringOp({ op: "page.append_block", input: {}, actor: { role: "author" }, isolation: "serializable" }, async () => "x");
    expect(runKeOpMock.mock.calls[0][1]).toEqual({ isolation: "serializable", retry: undefined });
  });
});
