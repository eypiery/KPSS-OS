import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * W5-D1a — ambient KE transaction (executor.ts) + runKeOp (ke-op.ts) birim
 * testleri. `@/db/client` sahte bir `db` ile değiştirilir: her
 * `db.transaction` çağrısı yeni, kimliği ayırt edilebilir bir sahte `tx`
 * üretir; `tx.transaction` bir savepoint'i taklit eder. Gerçek PostgreSQL
 * davranışı (rollback, 25P02, savepoint) ayrıca
 * `src/services/knowledge-engine/drizzle/__tests__/ke-ambient-tx.service.integration.test.ts`
 * içinde doğrulanır.
 */

interface FakeTx {
  readonly label: string;
  readonly isolation: string | undefined;
  readonly transaction: <T>(cb: (sp: FakeTx) => Promise<T>) => Promise<T>;
}

const state = vi.hoisted(() => ({
  txCount: 0,
  savepointCount: 0,
  rolledBack: [] as string[],
  committed: [] as string[],
}));

vi.mock("@/db/client", () => {
  function makeTx(label: string, isolation: string | undefined): FakeTx {
    return {
      label,
      isolation,
      async transaction<T>(cb: (sp: FakeTx) => Promise<T>): Promise<T> {
        state.savepointCount += 1;
        const sp = makeTx(`${label}/sp${state.savepointCount}`, isolation);
        try {
          const result = await cb(sp);
          state.committed.push(sp.label);
          return result;
        } catch (error) {
          state.rolledBack.push(sp.label);
          throw error;
        }
      },
    };
  }
  const db = {
    label: "db",
    async transaction<T>(cb: (tx: FakeTx) => Promise<T>, config?: { isolationLevel?: string }): Promise<T> {
      state.txCount += 1;
      const tx = makeTx(`tx${state.txCount}`, config?.isolationLevel);
      try {
        const result = await cb(tx);
        state.committed.push(tx.label);
        return result;
      } catch (error) {
        state.rolledBack.push(tx.label);
        throw error;
      }
    },
  };
  return { db };
});

const { db } = await import("@/db/client");
const { AmbientKeTransactionClosedError, currentAmbientKeTx, resolveExecutor, withKeSavepoint } = await import(
  "../executor"
);
const { KeOpIsolationMismatchError, runKeOp } = await import("../ke-op");

const label = (executor: unknown): string => (executor as { label: string }).label;
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));

/** Servis → servis → repository zincirini taklit eder: hiçbir katman `tx` geçmez. */
async function deepRepositoryCall(): Promise<string> {
  await tick();
  await Promise.resolve();
  return new Promise((resolve) => setImmediate(() => resolve(label(resolveExecutor()))));
}

beforeEach(() => {
  state.txCount = 0;
  state.savepointCount = 0;
  state.rolledBack.length = 0;
  state.committed.length = 0;
});

describe("resolveExecutor — açık tx → ambient → db", () => {
  it("ambient yokken paylaşılan db'ye düşer (bugünkü davranış)", () => {
    expect(resolveExecutor()).toBe(db);
    expect(currentAmbientKeTx()).toBeUndefined();
  });

  it("açıkça verilen tx her zaman kazanır — ambient varken bile", async () => {
    const explicit = { label: "explicit" };
    expect(resolveExecutor(explicit)).toBe(explicit);
    await runKeOp(async () => {
      expect(resolveExecutor(explicit)).toBe(explicit);
    });
  });

  it("runKeOp içinde iç içe (tx geçmeyen) çağrılar ambient tx'i görür", async () => {
    const seen = await runKeOp(async (tx) => {
      const nested = await deepRepositoryCall();
      return { nested, opened: label(tx) };
    });
    expect(seen.nested).toBe(seen.opened);
    expect(seen.opened).toBe("tx1");
    expect(resolveExecutor()).toBe(db);
  });
});

describe("ALS izolasyonu — eşzamanlı çağrılar arasında sızıntı yok", () => {
  it("iç içe geçen 10 eşzamanlı runKeOp her await sonrası YALNIZCA kendi tx'ini görür", async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        runKeOp(async (tx) => {
          const observed: string[] = [];
          for (let step = 0; step < 4; step += 1) {
            // Farklı gecikmeler, çağrıların birbirinin arasına girmesini garanti eder.
            await new Promise((resolve) => setTimeout(resolve, ((i * 7 + step * 3) % 5) + 1));
            observed.push(label(resolveExecutor()));
          }
          return { opened: label(tx), observed };
        }),
      ),
    );
    const opened = results.map((r) => r.opened);
    expect(new Set(opened).size).toBe(10);
    for (const r of results) {
      expect(r.observed).toEqual([r.opened, r.opened, r.opened, r.opened]);
    }
    expect(resolveExecutor()).toBe(db);
  });

  it("biri fırlatırken diğeri commit eder; hatalı olanın frame'i diğerine geçmez", async () => {
    const outcomes = await Promise.allSettled([
      runKeOp(async () => {
        await tick();
        throw new Error("op-A başarısız");
      }),
      runKeOp(async (tx) => {
        await tick();
        await tick();
        return label(resolveExecutor()) === label(tx);
      }),
    ]);
    expect(outcomes[0]!.status).toBe("rejected");
    expect(outcomes[1]).toEqual({ status: "fulfilled", value: true });
    expect(state.rolledBack).toHaveLength(1);
    expect(state.committed).toHaveLength(1);
  });

  it("op bittikten sonra sızmış bir devam kapanmış tx'e yazamaz (fail-closed)", async () => {
    let leaked: Promise<unknown> | undefined;
    await runKeOp(async () => {
      leaked = (async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return resolveExecutor();
      })();
    });
    await expect(leaked).rejects.toBeInstanceOf(AmbientKeTransactionClosedError);
    // Op'un DIŞINDAKİ bağlam etkilenmez.
    expect(resolveExecutor()).toBe(db);
  });
});

describe("runKeOp seçenekleri", () => {
  it("isolation db.transaction'a aktarılır; verilmezse config geçilmez", async () => {
    const spy = vi.spyOn(db, "transaction");
    await runKeOp(async () => undefined, { isolation: "serializable" });
    await runKeOp(async () => undefined);
    expect(spy.mock.calls[0]![1]).toEqual({ isolationLevel: "serializable" });
    expect(spy.mock.calls[1]![1]).toBeUndefined();
    spy.mockRestore();
  });

  it("iç içe runKeOp yeni transaction AÇMAZ, dıştakine katılır", async () => {
    await runKeOp(async (outer) => {
      const inner = await runKeOp(async (tx) => label(tx));
      expect(inner).toBe(label(outer));
    });
    expect(state.txCount).toBe(1);
  });

  it("iç içe runKeOp aynı izolasyonu isteyebilir; farklı izolasyon açık hatayla reddedilir", async () => {
    await runKeOp(
      async () => {
        await expect(runKeOp(async () => "ok", { isolation: "serializable" })).resolves.toBe("ok");
        await expect(runKeOp(async () => "x", { isolation: "read committed" })).rejects.toBeInstanceOf(
          KeOpIsolationMismatchError,
        );
      },
      { isolation: "serializable" },
    );
    await runKeOp(async () => {
      await expect(runKeOp(async () => "x", { isolation: "serializable" })).rejects.toBeInstanceOf(
        KeOpIsolationMismatchError,
      );
    });
  });

  it("retry: her deneme TAZE bir transaction + ambient frame ile fn'i baştan çalıştırır", async () => {
    const attemptsSeen: string[] = [];
    const retry = async <R>(attempt: () => Promise<R>): Promise<R> => {
      try {
        return await attempt();
      } catch {
        return attempt();
      }
    };
    const result = await runKeOp(
      async (tx) => {
        attemptsSeen.push(`${label(tx)}:${label(resolveExecutor())}`);
        if (attemptsSeen.length === 1) throw Object.assign(new Error("serialization"), { code: "40001" });
        return "done";
      },
      { retry, isolation: "serializable" },
    );
    expect(result).toBe("done");
    expect(attemptsSeen).toEqual(["tx1:tx1", "tx2:tx2"]);
    expect(state.rolledBack).toEqual(["tx1"]);
    expect(state.committed).toEqual(["tx2"]);
  });

  it("iç içe runKeOp'un retry'ı yok sayılır (retry yalnızca en dışta)", async () => {
    let innerRetryCalls = 0;
    const innerRetry = async <R>(attempt: () => Promise<R>): Promise<R> => {
      innerRetryCalls += 1;
      return attempt();
    };
    await runKeOp(async () => {
      await runKeOp(async () => undefined, { retry: innerRetry });
    });
    expect(innerRetryCalls).toBe(0);
  });
});

describe("withKeSavepoint", () => {
  it("ambient yokken fn doğrudan çalışır — transaction/savepoint açılmaz (davranış değişikliği yok)", async () => {
    const spy = vi.spyOn(db, "transaction");
    await expect(withKeSavepoint(async () => label(resolveExecutor()))).resolves.toBe("db");
    await expect(withKeSavepoint(async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(spy).not.toHaveBeenCalled();
    expect(state.savepointCount).toBe(0);
    spy.mockRestore();
  });

  it("ambient varken savepoint açar; içeride savepoint ambient'tir, sonra dış tx geri gelir", async () => {
    await runKeOp(async (tx) => {
      const inside = await withKeSavepoint(async () => deepRepositoryCall());
      expect(inside).toBe(`${label(tx)}/sp1`);
      expect(label(resolveExecutor())).toBe(label(tx));
    });
  });

  it("savepoint içindeki hata yalnızca savepoint'i geri alır; yutulursa dış tx commit eder", async () => {
    await runKeOp(async () => {
      try {
        await withKeSavepoint(async () => {
          throw new Error("fan-out başarısız");
        });
      } catch {
        // best-effort yol: yutulur
      }
    });
    expect(state.rolledBack).toEqual(["tx1/sp1"]);
    expect(state.committed).toEqual(["tx1"]);
  });
});
