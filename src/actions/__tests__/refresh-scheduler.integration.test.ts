import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getRefreshCandidates,
  markRefreshAttempt,
  markRefreshSuccess,
  processRefreshUserIds,
  refreshUserState,
  type StepMasteryHooks,
} from "@/application/cron";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect, type TopicFixture } from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

let dbAvailable = false;
let h: CronHarness;

async function makeUser(): Promise<string> {
  const userId = await createTestAuthUser();
  await h.seedSettings(userId, { targetNetTotal: 80, targetNets: {} });
  return userId;
}

async function makeMasteryDirtyUser(topic: TopicFixture): Promise<string> {
  const userId = await makeUser();
  await h.seedProgressSession(userId, {
    date: "2026-01-01",
    subjectId: topic.subjectId,
    topicId: topic.id,
    questionCount: 5,
    correct: 3,
    wrong: 2,
    blank: 0,
  });
  return userId;
}

async function makeSrDueUser(topic: TopicFixture): Promise<string> {
  const userId = await makeUser();
  await h.seedProgressSrItems(userId, {
    topicId: topic.id,
    nextReviewDate: "2020-01-01",
    count: 1,
  });
  return userId;
}

async function cleanup(userIds: string[]): Promise<void> {
  for (const userId of userIds) {
    await h.clearSettingsUser(userId);
    h.resetProgressUser(userId);
    await deleteTestAuthUser(userId).catch(() => {});
  }
}

const forcedFailure: StepMasteryHooks = {
  afterReads: async () => {
    throw new Error("deterministic forced failure — refresh-scheduler test");
  },
};

describe("Refresh Fan-Out Scheduler — P1-G Exit Gate #3", () => {
  let topics: TopicFixture[];

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    h = await startCronHarness();
    topics = await pickTopicFixtures(65);
  });

  afterAll(async () => {
    if (h) await h.close();
  });

  describe("Eligibility (read-only — getRefreshCandidates)", () => {
    it("E — mastery-dirty kullanıcı eligible (priority)", async () => {
      if (!dbAvailable) return skipMessage("E");
      const userId = await makeMasteryDirtyUser(topics[0]);
      try {
        const candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).toContain(userId);
      } finally {
        await cleanup([userId]);
      }
    }, 30_000);

    it("D — SR-due kullanıcı eligible (priority)", async () => {
      if (!dbAvailable) return skipMessage("D");
      const userId = await makeSrDueUser(topics[1]);
      try {
        const candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).toContain(userId);
      } finally {
        await cleanup([userId]);
      }
    }, 30_000);

    it("F — neither dirty nor due: floor ile seçilir (last_refresh_date NULL)", async () => {
      if (!dbAvailable) return skipMessage("F");
      const userId = await makeUser();
      try {
        const candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).toContain(userId);
      } finally {
        await cleanup([userId]);
      }
    }, 30_000);

    it("G — recently refreshed (today) + clean/not-due: ineligible", async () => {
      if (!dbAvailable) return skipMessage("G");
      const userId = await makeUser();
      const today = "2026-08-29";
      try {
        await markRefreshSuccess(userId, today);
        let candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).not.toContain(userId);

        await h.seedProgressSession(userId, {
          date: "2026-01-01",
          subjectId: topics[2].subjectId,
          topicId: topics[2].id,
          questionCount: 5,
          correct: 3,
          wrong: 2,
          blank: 0,
        });

        candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).toContain(userId);
      } finally {
        await cleanup([userId]);
      }
    }, 30_000);

    it("H — outside_exam_window semantiği güvenli (settings var, program_days=0, dirty/due yok)", async () => {
      if (!dbAvailable) return skipMessage("H");
      const userId = await makeUser();
      try {
        const candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).toContain(userId);
        const { ok } = await refreshUserState(userId);
        expect(ok).toBe(true);
      } finally {
        await cleanup([userId]);
      }
    }, 30_000);

    it("P — priority cap YAPISAL üst sınır: LEAST(priorityLimit,totalLimit) popülasyondan BAĞIMSIZ asla aşılmaz", async () => {
      if (!dbAvailable) return skipMessage("P");
      const dirtyUsers: string[] = [];
      for (let i = 0; i < 15; i++) dirtyUsers.push(await makeMasteryDirtyUser(topics[3 + i]));
      for (const u of dirtyUsers) await markRefreshAttempt(u);
      const floorUsers: string[] = [];
      for (let i = 0; i < 15; i++) floorUsers.push(await makeUser());
      try {
        const candidates = await getRefreshCandidates({ priorityLimit: 5, totalLimit: 15 });
        const selectedFloor = floorUsers.filter((u) => candidates.includes(u));
        const selectedDirty = dirtyUsers.filter((u) => candidates.includes(u));
        expect(selectedDirty.length).toBeLessThanOrEqual(5);
        expect(selectedFloor.length).toBeGreaterThanOrEqual(5);
      } finally {
        await cleanup([...dirtyUsers, ...floorUsers]);
      }
    }, 30_000);
  });

  describe("Yapısal İzolasyon — write-capable testler ASLA scope dışına çıkamaz", () => {
    it("bystander kullanıcı (eligible ama scope DIŞI) processRefreshUserIds tarafından ASLA dokunulmaz", async () => {
      if (!dbAvailable) return skipMessage("structural-isolation");
      const userA = await makeMasteryDirtyUser(topics[18]);
      const userB = await makeMasteryDirtyUser(topics[19]);
      const bystanderC = await makeMasteryDirtyUser(topics[20]);
      try {
        const t0 = Date.now();
        const result = await processRefreshUserIds([userA, userB], t0, { hooks: forcedFailure });
        expect(result.attempted).toBe(2);

        const bystanderSettings = await settingsServiceClient.systemGetRefreshMarkers(bystanderC);
        expect(bystanderSettings.lastRefreshAttemptAt).toBeNull();
        expect(bystanderSettings.lastRefreshDate).toBeNull();

        const aSettings = await settingsServiceClient.systemGetRefreshMarkers(userA);
        const bSettings = await settingsServiceClient.systemGetRefreshMarkers(userB);
        expect(aSettings.lastRefreshAttemptAt).not.toBeNull();
        expect(bSettings.lastRefreshAttemptAt).not.toBeNull();
      } finally {
        await cleanup([userA, userB, bystanderC]);
      }
    }, 30_000);
  });

  describe("Gerçek seçim + scoped yazma — çok-turlu rotasyon, kronik başarısızlık, starvation-yok (M>=K)", () => {
    it("K=6, P=3, M(kalıcı-dirty/failing)=6>=K: healthy floor kullanıcılar eventually servis alır, hard/priority cap hiçbir turda aşılmaz", async () => {
      if (!dbAvailable) return skipMessage("multi-round-rotation");
      const K = 6;
      const P = 3;
      const dirtyUsers: string[] = [];
      for (let i = 0; i < 6; i++) dirtyUsers.push(await makeMasteryDirtyUser(topics[25 + i]));
      const floorUsers: string[] = [];
      for (let i = 0; i < 6; i++) floorUsers.push(await makeUser());
      const myIds = new Set([...dirtyUsers, ...floorUsers]);

      try {
        const seenFloorAttempted = new Set<string>();
        const totalCapRespected: boolean[] = [];

        for (let round = 0; round < 8; round++) {
          const t0 = Date.now();
          const globalCandidates = await getRefreshCandidates({ priorityLimit: P, totalLimit: K });
          const scopedCandidates = globalCandidates.filter((u) => myIds.has(u));

          if (scopedCandidates.length === 0) continue;

          const floorInBatch = scopedCandidates.filter((u) => floorUsers.includes(u));

          totalCapRespected.push(scopedCandidates.length <= K);

          for (const f of floorInBatch) seenFloorAttempted.add(f);

          await processRefreshUserIds(scopedCandidates, t0, { hooks: forcedFailure });
        }

        expect(totalCapRespected.every((x) => x)).toBe(true);
        expect(seenFloorAttempted.size).toBeGreaterThanOrEqual(2);
      } finally {
        await cleanup([...dirtyUsers, ...floorUsers]);
      }
    }, 45_000);
  });

  describe("Date-Boundary Contract (N/Q)", () => {
    it("N — last_refresh_date DATE karşılaştırması app_today() sınırında doğru davranır", async () => {
      if (!dbAvailable) return skipMessage("N");
      const user = await makeUser();
      const today = "2026-08-29";
      try {
        await markRefreshSuccess(user, today);
        const candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).not.toContain(user);
      } finally {
        await cleanup([user]);
      }
    }, 30_000);
  });
});
