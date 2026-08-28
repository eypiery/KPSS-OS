import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import type { CreateInsightInput } from "@kpss/contracts";
import { AnalyticsServiceClient, analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../../../services/analytics-api/src/app.js";
import {
  createTestAnalyticsDatabase,
  type TestAnalyticsPostgresInstance,
} from "../../../services/analytics-api/src/__tests__/test-pg-helper.js";
import { tryConnect } from "@/db/__tests__/test-db";

/**
 * INSIGHTS-CUTOVER-A — the persisted rule-engine `insights` table is served from
 * the Standalone Analytics service (its own PostgreSQL). This exercises the real
 * application seam: the shared `analyticsServiceClient` (lazy env resolution, the
 * exact object the dashboard loader / Server Actions / cron / backup use) against
 * a booted Analytics API. Proves the dashboard strip, mark-read / archive, the
 * nightly reconcile (create + resolve + dedupe + R1 dirty-topic exception),
 * cross-user isolation, internal service-auth rejection, backup export/import,
 * outage behaviour (never a Core fallback), and a zero Core `insights` delta.
 */

const SERVICE_SECRET = "insights-cutover-integration-secret";
const USER_A = "a1a1a1a1-1111-4000-8000-0000000000a1";
const USER_B = "b2b2b2b2-2222-4000-8000-0000000000b2";
const TOKEN_A = "jwt-insights-cutover-a";
const TOKEN_B = "jwt-insights-cutover-b";

let db: TestAnalyticsPostgresInstance;
let app: AnalyticsAppInstance;
let baseUrl: string;
let client: AnalyticsServiceClient;
let prevBaseUrl: string | undefined;
let prevSecret: string | undefined;

function signal(over: Partial<CreateInsightInput> = {}): CreateInsightInput {
  return {
    type: "zayif_konu",
    severity: "uyari",
    title: "Zayıf konu",
    body: "Bu konuda doğruluk düşük.",
    ruleKey: "R1",
    dedupeKey: `R1:${randomUUID()}`,
    ...over,
  };
}

beforeAll(async () => {
  db = await createTestAnalyticsDatabase();

  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN_A, { sub: USER_A, email: "a@kpss.test", role: "authenticated" });
  verifier.registerMockToken(TOKEN_B, { sub: USER_B, email: "b@kpss.test", role: "authenticated" });

  app = createAnalyticsApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-analytics-insights-cutover-test",
      serviceSecret: SERVICE_SECRET,
    },
    verifier,
    dbClient: db.sql,
  });
  const { port } = await app.server.listen(0);
  baseUrl = `http://127.0.0.1:${port}`;
  client = new AnalyticsServiceClient({ baseUrl, timeoutMs: 4000, serviceSecret: SERVICE_SECRET });

  // Point the shared singleton (lazy env resolution) at the booted service —
  // this is what dashboard-data.ts / actions/insights.ts / cron.ts resolve.
  prevBaseUrl = process.env.ANALYTICS_API_BASE_URL;
  prevSecret = process.env.ANALYTICS_SERVICE_SECRET;
  process.env.ANALYTICS_API_BASE_URL = baseUrl;
  process.env.ANALYTICS_SERVICE_SECRET = SERVICE_SECRET;
});

afterAll(async () => {
  if (app) await app.close();
  if (db) await db.close();
  if (prevBaseUrl === undefined) delete process.env.ANALYTICS_API_BASE_URL;
  else process.env.ANALYTICS_API_BASE_URL = prevBaseUrl;
  if (prevSecret === undefined) delete process.env.ANALYTICS_SERVICE_SECRET;
  else process.env.ANALYTICS_SERVICE_SECRET = prevSecret;
});

afterEach(async () => {
  await db.sql`DELETE FROM insights WHERE user_id IN (${USER_A}::uuid, ${USER_B}::uuid)`;
});

describe("INSIGHTS-CUTOVER-A: persisted insights through the Analytics service", () => {
  it("dashboard strip lists active insights via the shared singleton, severity-first", async () => {
    await client.systemReconcileInsights(USER_A, {
      signals: [
        signal({ severity: "bilgi", dedupeKey: "R1:bilgi" }),
        signal({ severity: "kritik", dedupeKey: "R2:kritik", ruleKey: "R2", type: "dusus_trendi" }),
        signal({ severity: "uyari", dedupeKey: "R1:uyari" }),
      ],
      evaluatedTopicIds: [],
    });

    const strip = await analyticsServiceClient.listActiveInsights(TOKEN_A);
    expect(strip.map((i) => i.severity)).toEqual(["kritik", "uyari", "bilgi"]);
  });

  it("mark-read + archive mutations round-trip and surface not-found", async () => {
    await client.systemReconcileInsights(USER_A, {
      signals: [signal({ dedupeKey: "R1:read" }), signal({ dedupeKey: "R1:archive" })],
      evaluatedTopicIds: [],
    });
    const [readTarget, archiveTarget] = await analyticsServiceClient.listActiveInsights(TOKEN_A);

    expect(await analyticsServiceClient.markInsightRead(TOKEN_A, readTarget.id)).toBe(true);
    expect(await analyticsServiceClient.archiveInsight(TOKEN_A, archiveTarget.id)).toBe(true);

    const read = await analyticsServiceClient.listInsights(TOKEN_A, { status: "okundu" });
    const archived = await analyticsServiceClient.listInsights(TOKEN_A, { status: "arsiv" });
    expect(read.map((i) => i.id)).toContain(readTarget.id);
    expect(archived.map((i) => i.id)).toContain(archiveTarget.id);

    await expect(
      analyticsServiceClient.markInsightRead(TOKEN_A, "deadbeef-0000-4000-8000-000000000000"),
    ).rejects.toThrow();
  });

  it("nightly reconcile: resolves stale, honours the R1 dirty-topic exception, dedupes", async () => {
    const T_DIRTY = "d1d1d1d1-0000-4000-8000-000000000001";
    const T_CLEAN = "c1c1c1c1-0000-4000-8000-000000000002";

    await client.systemReconcileInsights(USER_A, {
      signals: [
        signal({ dedupeKey: "R1:dirty", topicId: T_DIRTY }),
        signal({ dedupeKey: "R1:clean", topicId: T_CLEAN }),
        signal({ dedupeKey: "R2:sub", ruleKey: "R2", type: "dusus_trendi" }),
      ],
      evaluatedTopicIds: [T_DIRTY, T_CLEAN],
    });
    expect((await client.listActiveInsights(TOKEN_A)).length).toBe(3);

    // Only R1:dirty re-fires. R2:sub is reconciled → resolved. T_CLEAN was not
    // re-evaluated so its stale R1 is left alone. R1:dirty is deduped.
    const res = await client.systemReconcileInsights(USER_A, {
      signals: [signal({ dedupeKey: "R1:dirty", topicId: T_DIRTY })],
      evaluatedTopicIds: [T_DIRTY],
    });
    expect(res).toEqual({ created: 0, resolved: 1 });

    const active = await client.listActiveInsights(TOKEN_A);
    expect(active.map((i) => i.dedupeKey).sort()).toEqual(["R1:clean", "R1:dirty"]);

    // Two identical concurrent reconciles never double-insert.
    await Promise.all([
      client.systemReconcileInsights(USER_A, {
        signals: [signal({ dedupeKey: "R1:dirty", topicId: T_DIRTY })],
        evaluatedTopicIds: [T_DIRTY],
      }),
      client.systemReconcileInsights(USER_A, {
        signals: [signal({ dedupeKey: "R1:dirty", topicId: T_DIRTY })],
        evaluatedTopicIds: [T_DIRTY],
      }),
    ]);
    const [{ n }] = await db.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM insights WHERE user_id = ${USER_A}::uuid AND dedupe_key = 'R1:dirty'
    `;
    expect(Number(n)).toBe(1);
  });

  it("cross-user isolation: A cannot read or mutate B's insights; import is user-scoped", async () => {
    await client.systemReconcileInsights(USER_B, {
      signals: [signal({ dedupeKey: "R1:b-only", title: "B" })],
      evaluatedTopicIds: [],
    });
    const bInsight = (await client.listActiveInsights(TOKEN_B))[0];

    expect(await analyticsServiceClient.listActiveInsights(TOKEN_A)).toHaveLength(0);
    await expect(analyticsServiceClient.markInsightRead(TOKEN_A, bInsight.id)).rejects.toThrow();
    await expect(analyticsServiceClient.archiveInsight(TOKEN_A, bInsight.id)).rejects.toThrow();

    await analyticsServiceClient.importInsightsBackup(TOKEN_A, []);
    expect((await client.listActiveInsights(TOKEN_B))[0]?.id).toBe(bInsight.id);
  });

  it("internal reconcile route is fail-closed on a missing / wrong / JWT-only credential", async () => {
    const attempts: Record<string, string>[] = [
      { "Content-Type": "application/json" },
      { "Content-Type": "application/json", "x-service-auth": "wrong" },
      { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_A}` },
    ];
    for (const headers of attempts) {
      const res = await fetch(`${baseUrl}/v1/internal/insights/reconcile`, {
        method: "POST",
        headers,
        body: JSON.stringify({ userId: USER_A, signals: [], evaluatedTopicIds: [] }),
      });
      expect(res.status).toBe(403);
    }
    const [{ n }] = await db.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM insights WHERE user_id = ${USER_A}::uuid
    `;
    expect(Number(n)).toBe(0);
  });

  it("backup export → import round-trips the insights slice with full fidelity", async () => {
    await client.systemReconcileInsights(USER_A, {
      signals: [
        signal({ dedupeKey: "R1:exp1", severity: "kritik" }),
        signal({ dedupeKey: "R4:exp2", ruleKey: "R4", type: "tekrar_birikimi" }),
      ],
      evaluatedTopicIds: [],
    });
    await analyticsServiceClient.markInsightRead(
      TOKEN_A,
      (await client.listActiveInsights(TOKEN_A)).find((i) => i.dedupeKey === "R4:exp2")!.id,
    );

    const backup = await analyticsServiceClient.exportInsightsBackup(TOKEN_A);
    expect(backup.insights).toHaveLength(2);

    await db.sql`DELETE FROM insights WHERE user_id = ${USER_A}::uuid`;
    const res = await analyticsServiceClient.importInsightsBackup(TOKEN_A, backup.insights);
    expect(res).toEqual({ success: true, counts: { insights: 2 } });

    const restored = await analyticsServiceClient.exportInsightsBackup(TOKEN_A);
    expect(restored.insights.map((i) => i.dedupeKey).sort()).toEqual(["R1:exp1", "R4:exp2"]);
    expect(restored.insights.find((i) => i.dedupeKey === "R4:exp2")?.status).toBe("okundu");
  });

  it("import never trusts the backup's userId — rows are re-owned by the caller", async () => {
    await analyticsServiceClient.importInsightsBackup(TOKEN_A, [
      {
        ...signal({ dedupeKey: "R1:foreign" }),
        id: randomUUID(),
        userId: USER_B, // hostile payload
        subjectId: null,
        topicId: null,
        status: "aktif",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);
    expect(await client.listActiveInsights(TOKEN_B)).toHaveLength(0);
    expect((await client.listActiveInsights(TOKEN_A)).map((i) => i.userId)).toEqual([USER_A]);
  });

  it("Analytics outage — the dashboard strip is empty and mutations throw, never a Core fallback", async () => {
    await client.systemReconcileInsights(USER_A, {
      signals: [signal({ dedupeKey: "R1:outage" })],
      evaluatedTopicIds: [],
    });
    const id = (await client.listActiveInsights(TOKEN_A))[0].id;

    const dead = new AnalyticsServiceClient({ baseUrl: "http://127.0.0.1:1", timeoutMs: 400 });
    expect(await dead.listActiveInsights(TOKEN_A)).toEqual([]);
    await expect(dead.markInsightRead(TOKEN_A, id)).rejects.toThrow(/unreachable|unavailable/i);
  });

  it("zero Core `insights` delta across a full user + cron + backup cycle", async () => {
    const core = await tryConnect();
    if (!core) {
      console.warn("[skip] Core insights delta assertion — isolated TEST Core DB not configured.");
    }
    try {
      const beforeCore = core
        ? Number((await core`SELECT count(*)::int AS n FROM insights WHERE user_id = ${USER_A}::uuid`)[0].n)
        : 0;

      await client.systemReconcileInsights(USER_A, {
        signals: [signal({ dedupeKey: "R1:delta" })],
        evaluatedTopicIds: [],
      });
      const id = (await client.listActiveInsights(TOKEN_A))[0].id;
      await analyticsServiceClient.markInsightRead(TOKEN_A, id);
      await analyticsServiceClient.archiveInsight(TOKEN_A, id);
      const backup = await analyticsServiceClient.exportInsightsBackup(TOKEN_A);
      await analyticsServiceClient.importInsightsBackup(TOKEN_A, backup.insights);

      if (core) {
        const afterCore = Number(
          (await core`SELECT count(*)::int AS n FROM insights WHERE user_id = ${USER_A}::uuid`)[0].n,
        );
        expect(afterCore).toBe(beforeCore);
        expect(afterCore).toBe(0);
      }

      const [{ n }] = await db.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM insights WHERE user_id = ${USER_A}::uuid
      `;
      expect(Number(n)).toBe(1);
    } finally {
      if (core) await core.end({ timeout: 1 });
    }
  });
});
