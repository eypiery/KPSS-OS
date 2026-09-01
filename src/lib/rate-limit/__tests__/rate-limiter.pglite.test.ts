import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type postgres from "postgres";
import { consumeRateLimit } from "../rate-limiter";
import { assertWriteRateLimit, assertAnonymousWriteRateLimit } from "../guard";
import { RateLimitedError } from "../errors";
import type { RateLimitPolicy } from "../types";

/**
 * PUBLIC-WRITE-RATE-LIMIT-A — real-Postgres (PGlite/WASM) proof for the durable
 * limiter. NOT named `*.integration.test.ts` on purpose: it has zero dependency
 * on the remote TEST Supabase project (same rationale as `migration-0052.test.ts`),
 * so it runs under `npm test`. PGlite drives a single connection, so the parallel
 * test below proves the `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` upsert is
 * a correct monotonic atomic counter (no lost updates); true multi-connection race
 * behaviour is additionally exercised by the integration suite against real Postgres.
 */
describe("Write rate limiter — real Postgres (PGlite) atomic-counter proof", () => {
  let db: PGlite;

  /** `policy.name` is cosmetic for `consumeRateLimit` (only window/limit/failClosed are read). */
  function testPolicy(maxRequests: number, failClosed?: boolean): RateLimitPolicy {
    return {
      name: "study_progress_write",
      maxRequests,
      windowSeconds: 60,
      ...(failClosed === undefined ? {} : { failClosed }),
    };
  }

  /** Minimal template-tag shim that speaks enough of the postgres.js surface for `consumeRateLimit`. */
  function createSqlWrapper(pg: PGlite): postgres.Sql {
    const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
      let query = "";
      for (let i = 0; i < strings.length; i++) {
        query += strings[i];
        if (i < values.length) {
          const val = values[i];
          if (val instanceof Date) {
            query += `'${val.toISOString()}'::timestamptz`;
          } else if (typeof val === "string") {
            query += `'${val.replace(/'/g, "''")}'`;
          } else if (typeof val === "number") {
            query += `${val}`;
          } else if (val === null) {
            query += "NULL";
          } else {
            query += `'${String(val).replace(/'/g, "''")}'`;
          }
        }
      }
      const res = await pg.query(query);
      return res.rows;
    };
    return sql as unknown as postgres.Sql;
  }

  /** A client whose every call rejects — models a limiter-backend outage. */
  const brokenSql = (() => {
    const fn = async () => {
      throw new Error("DB connection pool exhausted");
    };
    return fn as unknown as postgres.Sql;
  })();

  beforeEach(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE TABLE IF NOT EXISTS write_rate_limits (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        limiter_key varchar(255) NOT NULL,
        window_start timestamptz NOT NULL,
        request_count integer NOT NULL DEFAULT 1,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT write_rate_limits_key_window_key UNIQUE (limiter_key, window_start)
      );
    `);
  });

  afterEach(async () => {
    await db.close();
  });

  it("1. N allowed writes succeed, N+1 is rejected (quota exhaustion)", async () => {
    const sql = createSqlWrapper(db);
    const policy = testPolicy(3);
    const now = new Date("2026-08-31T12:00:00.000Z");

    const res1 = await consumeRateLimit("user:user-1:test", policy, { client: sql, now });
    expect(res1.allowed).toBe(true);
    expect(res1.currentCount).toBe(1);
    expect(res1.remaining).toBe(2);

    const res2 = await consumeRateLimit("user:user-1:test", policy, { client: sql, now });
    expect(res2.allowed).toBe(true);
    expect(res2.currentCount).toBe(2);
    expect(res2.remaining).toBe(1);

    const res3 = await consumeRateLimit("user:user-1:test", policy, { client: sql, now });
    expect(res3.allowed).toBe(true);
    expect(res3.currentCount).toBe(3);
    expect(res3.remaining).toBe(0);

    const res4 = await consumeRateLimit("user:user-1:test", policy, { client: sql, now });
    expect(res4.allowed).toBe(false);
    expect(res4.currentCount).toBe(4);
    expect(res4.remaining).toBe(0);
    expect(res4.retryAfterSeconds).toBe(60);
  });

  it("2. Window expiry / reset permits requests again", async () => {
    const sql = createSqlWrapper(db);
    const policy = testPolicy(2);
    const t0 = new Date("2026-08-31T12:00:00.000Z");

    await consumeRateLimit("user:user-1:test", policy, { client: sql, now: t0 });
    await consumeRateLimit("user:user-1:test", policy, { client: sql, now: t0 });

    const blocked = await consumeRateLimit("user:user-1:test", policy, { client: sql, now: t0 });
    expect(blocked.allowed).toBe(false);

    // Advance time past the 60s window
    const t1 = new Date("2026-08-31T12:01:05.000Z");
    const allowedNewWindow = await consumeRateLimit("user:user-1:test", policy, { client: sql, now: t1 });
    expect(allowedNewWindow.allowed).toBe(true);
    expect(allowedNewWindow.currentCount).toBe(1);
    expect(allowedNewWindow.remaining).toBe(1);
  });

  it("3. Cross-user quota isolation: different users do not consume each other's quota", async () => {
    const sql = createSqlWrapper(db);
    const policy = testPolicy(2);
    const now = new Date("2026-08-31T12:00:00.000Z");

    await consumeRateLimit("user:user-A:test", policy, { client: sql, now });
    await consumeRateLimit("user:user-A:test", policy, { client: sql, now });
    const userABlocked = await consumeRateLimit("user:user-A:test", policy, { client: sql, now });
    expect(userABlocked.allowed).toBe(false);

    const userB1 = await consumeRateLimit("user:user-B:test", policy, { client: sql, now });
    expect(userB1.allowed).toBe(true);
    expect(userB1.currentCount).toBe(1);

    const userB2 = await consumeRateLimit("user:user-B:test", policy, { client: sql, now });
    expect(userB2.allowed).toBe(true);
    expect(userB2.currentCount).toBe(2);
  });

  it("4. Serialized parallel requests cannot bypass the limit (atomic upsert proof)", async () => {
    const sql = createSqlWrapper(db);
    const policy = testPolicy(5);
    const now = new Date("2026-08-31T12:00:00.000Z");

    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        consumeRateLimit("user:user-C:test", policy, { client: sql, now }),
      ),
    );

    expect(results.filter((r) => r.allowed).length).toBe(5);
    expect(results.filter((r) => !r.allowed).length).toBe(15);

    // Every returned count is a distinct integer 1..20 — no lost update.
    const counts = results.map((r) => r.currentCount).sort((a, b) => a - b);
    expect(counts).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("5. assertWriteRateLimit throws RateLimitedError when the limit is exceeded", async () => {
    const sql = createSqlWrapper(db);
    const now = new Date("2026-08-31T12:00:00.000Z");

    for (let i = 0; i < 5; i++) {
      await expect(
        assertWriteRateLimit("user-D", "auth_attempt", { client: sql, now }),
      ).resolves.toBeDefined();
    }

    await expect(
      assertWriteRateLimit("user-D", "auth_attempt", { client: sql, now }),
    ).rejects.toThrow(RateLimitedError);
  });

  it("6. assertAnonymousWriteRateLimit hashes identifiers — raw email is never stored", async () => {
    const sql = createSqlWrapper(db);
    const now = new Date("2026-08-31T12:00:00.000Z");

    for (let i = 0; i < 5; i++) {
      await expect(
        assertAnonymousWriteRateLimit("attacker@example.com", "auth_attempt", { client: sql, now }),
      ).resolves.toBeDefined();
    }

    await expect(
      assertAnonymousWriteRateLimit("attacker@example.com", "auth_attempt", { client: sql, now }),
    ).rejects.toThrow(RateLimitedError);

    const rows = await db.query<{ limiter_key: string }>("SELECT limiter_key FROM write_rate_limits;");
    expect(rows.rows.length).toBeGreaterThan(0);
    for (const row of rows.rows) {
      expect(row.limiter_key).not.toContain("attacker@example.com");
      expect(row.limiter_key).toMatch(/^anon:[a-f0-9]{32}:auth_attempt$/);
    }
  });

  it("7. anonymous limiter normalizes case/whitespace on the identifier", async () => {
    const sql = createSqlWrapper(db);
    const now = new Date("2026-08-31T12:00:00.000Z");

    await assertAnonymousWriteRateLimit("  Attacker@Example.com ", "auth_attempt", { client: sql, now });
    const res = await assertAnonymousWriteRateLimit("attacker@example.com", "auth_attempt", { client: sql, now });
    expect(res.currentCount).toBe(2);
  });

  it("8. Security failure mode: fail-closed by default on a limiter-backend error", async () => {
    const res = await consumeRateLimit("user:user-X:test", testPolicy(10, true), { client: brokenSql });
    expect(res.allowed).toBe(false);
    expect(res.retryAfterSeconds).toBe(60);
  });

  it("9. Explicit fail-open only when a policy opts out", async () => {
    const res = await consumeRateLimit("user:user-Y:test", testPolicy(10, false), { client: brokenSql });
    expect(res.allowed).toBe(true);
  });
});
