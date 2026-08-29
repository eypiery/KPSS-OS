import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  pickCanonicalTopicFixtures,
  tryConnect,
} from "@/db/__tests__/test-db";
import { buildAiCoachContext, buildFastAiCoachContext } from "../context";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

let dbAvailable = false;
let userA: string;
let userB: string;
let h: CronHarness;

beforeAll(async () => {
  const sql = await tryConnect();
  dbAvailable = sql !== null;
  if (!dbAvailable) return;
  await sql?.end({ timeout: 1 });

  h = await startCronHarness();
  userA = await createTestAuthUser();
  userB = await createTestAuthUser();
});

afterAll(async () => {
  if (h) await h.close();
  if (!dbAvailable) return;
  if (userA) await deleteTestAuthUser(userA).catch(() => {});
  if (userB) await deleteTestAuthUser(userB).catch(() => {});
});

describe("AI Coach Context Integration Tests", () => {
  it("oturum açmış kullanıcının çalışma verilerini doğru ve yalıtılmış şekilde toplar", async () => {
    if (!dbAvailable) return;

    const [t1] = await pickCanonicalTopicFixtures(1);
    const today = new Date().toISOString().slice(0, 10);

    // User A verileri: Settings, Planner, Progress
    await h.seedSettings(userA, {
      examDate: "2026-10-15",
      targetNetTotal: 85,
      targetNets: {},
    });

    await h.seedPlannerProgram(userA, [
      {
        date: today,
        dayNumber: 1,
        phase: "temel",
        tasks: [
          { type: "konu_calisma", title: "Tarih Konu Çalışması", status: "tamamlandi" },
          { type: "soru_cozumu", title: "Matematik Soru Çözümü", status: "bekliyor" },
        ],
      },
    ]);

    await h.seedProgressSession(userA, {
      date: today,
      subjectId: t1.subjectId,
      topicId: t1.id,
      questionCount: 40,
      correct: 30,
      wrong: 8,
      blank: 2,
    });

    const contextA = await buildAiCoachContext(userA);

    expect(contextA.targetExamDate).toBe("2026-10-15");
    expect(contextA.recentStudySummary.totalQuestions).toBeGreaterThanOrEqual(40);
    expect(contextA.todayProgram.tasks).toHaveLength(2);
    expect(contextA.todayProgram.tasks.find((t) => t.title === "Tarih Konu Çalışması")?.isCompleted).toBe(true);

    // User B için veriler yalıtılmış olmalıdır (boş/sıfır)
    const contextB = await buildAiCoachContext(userB);
    expect(contextB.todayProgram.tasks).toHaveLength(0);
  });

  it("buildFastAiCoachContext — hafif bağlamı doğru oluşturur", async () => {
    if (!dbAvailable) return;

    const fastContext = await buildFastAiCoachContext(userA);
    expect(fastContext.snapshotDate).toBeDefined();
    expect(fastContext.todayTasks).toHaveLength(2);
  });
});
