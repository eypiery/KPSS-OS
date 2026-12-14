/**
 * @fileoverview PLANNER-CUTOVER-A — application-path integration proof.
 *
 * Real Planner PostgreSQL (or embedded PG16) + in-process Planner API + the
 * production PlannerServiceClient. Proves /program, /program/[dayNumber] and the
 * task/rest-day mutations round-trip through the service (never Core), that
 * curriculum keys resolve to names via @kpss/curriculum, and that users are isolated.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import { getSubjectByKey, getTopic, CANONICAL_SUBJECT_KEYS } from "@kpss/curriculum";
import { createPlannerApp, type PlannerAppInstance } from "../../services/planner-api/src/app.js";
import {
  createTestPlannerDatabase,
  type TestPostgresInstance,
} from "../../services/planner-api/src/__tests__/test-pg-helper.js";
import { PostgresPlannerRepository } from "../../services/planner-api/src/adapters/postgres-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../../services/planner-api/src/adapters/providers.js";
import { MockPlannerClock } from "../../services/planner-api/src/domain/clock.js";
import { PlannerServiceClient } from "@/lib/api-edge/planner-client";

const USER_A = "aaaa1111-1111-4000-8000-000000000001";
const USER_B = "bbbb2222-2222-4000-8000-000000000002";
const TOKEN_A = "test-jwt-planner-cutover-user-a";
const TOKEN_B = "test-jwt-planner-cutover-user-b";

describe("PLANNER-CUTOVER-A: application-path integration", () => {
  let db: TestPostgresInstance;
  let app: PlannerAppInstance;
  let client: PlannerServiceClient;

  beforeAll(async () => {
    db = await createTestPlannerDatabase();
    // Do not TRUNCATE — this suite may share a live test DB with other planner
    // suites. It uses dedicated user ids and idempotent provisioning instead.
    await db.sql`DELETE FROM tasks WHERE user_id IN (${USER_A}::uuid, ${USER_B}::uuid)`;
    await db.sql`DELETE FROM program_days WHERE user_id IN (${USER_A}::uuid, ${USER_B}::uuid)`;

    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(TOKEN_A, { sub: USER_A, email: "a@kpss.test", role: "authenticated" });
    verifier.registerMockToken(TOKEN_B, { sub: USER_B, email: "b@kpss.test", role: "authenticated" });

    app = createPlannerApp({
      config: { port: 0, environment: "test", serviceName: "kpss-planner-cutover-int" },
      verifier,
      repository: new PostgresPlannerRepository(db.sql),
      clock: new MockPlannerClock("2026-07-15"),
      curriculumProvider: new CanonicalPlannerCurriculumProvider(),
      progressProvider: new InMemoryPlannerProgressProvider(),
      settingsProvider: new InMemoryPlannerSettingsProvider(),
    });
    const { port } = await app.server.listen(0);
    client = new PlannerServiceClient({ baseUrl: `http://127.0.0.1:${port}`, timeoutMs: 4000 });

    await client.ensureProgramProvisioned(TOKEN_A, { provisioningDate: "2026-07-15" });
  });

  afterAll(async () => {
    await app.close();
    await db.close();
  });

  it("/program overview comes from the Planner service (82 canonical days)", async () => {
    const overview = await client.getProgramOverview(TOKEN_A);
    expect(overview.totalDays).toBe(82);
    expect(overview.days[0].date).toBe("2026-07-15");
    expect(overview.days[81].date).toBe("2026-10-04");
    expect(typeof overview.days[0].tasksCount).toBe("number");
  });

  it("/program/[dayNumber] detail resolves curriculum keys to names via @kpss/curriculum", async () => {
    const day = await client.getProgramDay(TOKEN_A, 1);
    expect(day).not.toBeNull();
    const withCurriculum = day!.tasks.find((t) => t.subjectKey !== null);
    expect(withCurriculum).toBeDefined();
    expect(CANONICAL_SUBJECT_KEYS).toContain(withCurriculum!.subjectKey as string);

    const subjectName = getSubjectByKey(withCurriculum!.subjectKey as string)?.name;
    expect(typeof subjectName).toBe("string");
    if (withCurriculum!.topicKey) {
      const topicName = getTopic(withCurriculum!.subjectKey as string, withCurriculum!.topicKey)?.name;
      expect(typeof topicName).toBe("string");
    }

    expect(await client.getProgramDay(TOKEN_A, 999)).toBeNull();
  });

  it("task status mutation round-trips through the service", async () => {
    const day = await client.getProgramDay(TOKEN_A, 1);
    const task = day!.tasks[0];

    const updated = await client.setTaskStatus(TOKEN_A, task.id, { status: "tamamlandi" });
    expect(updated.status).toBe("tamamlandi");

    const reloaded = await client.getProgramDay(TOKEN_A, 1);
    expect(reloaded!.tasks.find((t) => t.id === task.id)!.status).toBe("tamamlandi");
  });

  it("rest-day declaration round-trips through the service", async () => {
    const day2 = await client.getProgramDay(TOKEN_A, 2);
    const pendingBefore = day2!.tasks.filter((t) => t.status === "bekliyor").length;
    expect(pendingBefore).toBeGreaterThan(0);

    const res = await client.declareRestDay(TOKEN_A, day2!.id);
    expect(res.ok).toBe(true);

    const day2After = await client.getProgramDay(TOKEN_A, 2);
    expect(day2After!.isRestDay).toBe(true);
    const day3 = await client.getProgramDay(TOKEN_A, 3);
    expect(day3!.tasks.filter((t) => t.carriedFromTaskId !== null).length).toBe(pendingBefore);
  });

  it("cross-user isolation: User B cannot read or mutate User A's program", async () => {
    const overviewB = await client.getProgramOverview(TOKEN_B);
    expect(overviewB.totalDays).toBe(0);

    const day1A = await client.getProgramDay(TOKEN_A, 1);
    expect(await client.getProgramDay(TOKEN_B, 1)).toBeNull();

    await expect(
      client.setTaskStatus(TOKEN_B, day1A!.tasks[0].id, { status: "tamamlandi" }),
    ).rejects.toThrow();
    await expect(client.declareRestDay(TOKEN_B, day1A!.id)).rejects.toThrow();
  });

  it("the Planner DB the flow writes to holds only program_days + tasks (+ W4-L source tables domain_outbox, planner_stream; + W8 planner_fact_stream, domain_outbox_platform_delivery)", async () => {
    const tables = await db.sql<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    const names = tables.map((t) => t.table_name).sort();
    // W4-L (docs/architecture/W4L_PLANNER_SOURCE.md §3): Planner owns its event source —
    // a transactional outbox and the per-learner sequence row. Nothing else is allowed.
    expect(names).toEqual(["domain_outbox", "domain_outbox_platform_delivery", "planner_fact_stream", "planner_stream", "program_days", "tasks"]);
  });
});
