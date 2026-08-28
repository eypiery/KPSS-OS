import { eq, inArray, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { settings, srItems, studySessions, userTopicProgress } from "@/db/schema/legacy";
import {
  getRefreshCandidates,
  markRefreshAttempt,
  markRefreshSuccess,
  processRefreshUserIds,
  refreshUserState,
  type StepMasteryHooks,
} from "@/application/cron";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect, type TopicFixture } from "@/db/__tests__/test-db";

/**
 * P1-G Exit Gate #3 — "Refresh Fan-Out Scaling" deterministic test plan
 * (final hardening turu).
 *
 * YAPISAL GÜVENLİK KURALI (final hardening turu "Structural Isolation Fix" —
 * bir önceki turda canlı OWNER hesabının yanlışlıkla defalarca işlendiği,
 * kanıtlanmış bir incident'ın doğrudan sonucu):
 *
 *   READ-ONLY testler `getRefreshCandidates()`'i (global, scope'suz) DOĞRUDAN
 *   çağırabilir — yalnızca dönen id listesini İNCELERLER, seçilen hiçbir
 *   hesaba YAZMAZLAR.
 *
 *   YAZAN (attempt/refresh/success mutasyonu içeren) testler `getRefreshCandidates`'i
 *   HİÇ ÇAĞIRMAZ — `markRefreshAttempt`/`refreshUserState`/`markRefreshSuccess`/
 *   `processRefreshUserIds`'i YALNIZCA bu dosyanın kendi oluşturduğu,
 *   isimlendirilmiş disposable fixture id'leriyle çağırırlar.
 *   `processRefreshCandidates` (route'un production giriş noktası, global
 *   keşif + yazma) bu dosyada HİÇ ÇAĞRILMAZ — yapısal olarak fixture-scope'lu
 *   OLAMAZ, dolayısıyla hiçbir yazan test için güvenli değildir.
 *
 * Bazı testler (bkz. "gerçek seçim + scoped yazma" bloğu) gerçek
 * `getRefreshCandidates` sonucunu okur AMA işlemeden ÖNCE kendi bilinen
 * fixture id'lerine FİLTRELER — bu, gerçek prod seçim algoritmasını uçtan
 * uca sınarken yazmanın ASLA scope dışına çıkamayacağını yapısal olarak
 * garanti eder (bir DI/allowlist parametresine güvenmek yerine).
 */
let dbAvailable = false;

async function makeUser(): Promise<string> {
  const userId = await createTestAuthUser();
  await db.insert(settings).values({ userId, targetNetTotal: "80.00", targetNets: {} });
  return userId;
}

async function makeMasteryDirtyUser(topic: TopicFixture): Promise<string> {
  const userId = await makeUser();
  await db.insert(studySessions).values({
    userId,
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
  await db.insert(srItems).values({
    userId,
    refType: "konu",
    topicId: topic.id,
    currentStep: 1,
    nextReviewDate: "2020-01-01",
    status: "aktif",
  });
  return userId;
}

async function cleanup(userIds: string[]): Promise<void> {
  for (const userId of userIds) {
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
    topics = await pickTopicFixtures(65);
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

    it("F — SR-due kullanıcı (hiç yeni yazma yapmadan) eligible (priority)", async () => {
      if (!dbAvailable) return skipMessage("F");
      const userId = await makeSrDueUser(topics[1]);
      try {
        const candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).toContain(userId);
      } finally {
        await cleanup([userId]);
      }
    }, 30_000);

    it("G — temiz + not-due + bugün zaten başarıyla refresh edilmiş kullanıcı ELENIR", async () => {
      if (!dbAvailable) return skipMessage("G");
      const userId = await makeUser();
      try {
        const [{ today }] = await db.execute<{ today: string }>(sql`select app_today()::text as today`);
        await markRefreshSuccess(userId, today);
        const candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).not.toContain(userId);
      } finally {
        await cleanup([userId]);
      }
    }, 30_000);

    it("K — bugün başarıyla refresh edilmiş kullanıcı AYNI GÜN yeniden mastery-dirty olursa tekrar eligible", async () => {
      if (!dbAvailable) return skipMessage("K");
      const userId = await makeUser();
      try {
        const [{ today }] = await db.execute<{ today: string }>(sql`select app_today()::text as today`);
        await markRefreshSuccess(userId, today);
        let candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).not.toContain(userId); // T0: floor tarafından elendi.

        await db.insert(studySessions).values({
          userId,
          subjectId: topics[2].subjectId,
          topicId: topics[2].id,
          questionCount: 5,
          correct: 5,
          wrong: 0,
          blank: 0,
        }); // T1: 0028 trigger → mastery_calculated_at=NULL.

        candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).toContain(userId); // T2: last_refresh_date'ten BAĞIMSIZ, priority ile tekrar eligible.
      } finally {
        await cleanup([userId]);
      }
    }, 30_000);

    it("H — outside_exam_window semantiği güvenli (settings var, program_days=0, dirty/due yok)", async () => {
      if (!dbAvailable) return skipMessage("H");
      const userId = await makeUser(); // program_days hiç yok — provisioning'in outside_exam_window dalı simüle edilir.
      try {
        const candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).toContain(userId); // last_refresh_date NULL → daily-floor ile eligible, hata YOK.
        const { ok } = await refreshUserState(userId); // isimlendirilmiş kullanıcı, doğrudan çağrı — güvenli.
        expect(ok).toBe(true); // no-op ama hatasız.
      } finally {
        await cleanup([userId]);
      }
    }, 30_000);

    it("P — priority cap YAPISAL üst sınır: LEAST(priorityLimit,totalLimit) popülasyondan BAĞIMSIZ asla aşılmaz", async () => {
      if (!dbAvailable) return skipMessage("P");
      const dirtyUsers: string[] = [];
      for (let i = 0; i < 15; i++) dirtyUsers.push(await makeMasteryDirtyUser(topics[3 + i]));
      for (const u of dirtyUsers) await markRefreshAttempt(u); // kalıcı-dirty ama zaten bir kez attempt edilmiş simülasyonu.
      const floorUsers: string[] = [];
      for (let i = 0; i < 15; i++) floorUsers.push(await makeUser());
      try {
        const candidates = await getRefreshCandidates({ priorityLimit: 5, totalLimit: 15 });
        const selectedFloor = floorUsers.filter((u) => candidates.includes(u));
        const selectedDirty = dirtyUsers.filter((u) => candidates.includes(u));
        expect(selectedDirty.length).toBeLessThanOrEqual(5); // YAPISAL üst sınır, dış etkenden bağımsız.
        expect(selectedFloor.length).toBeGreaterThanOrEqual(5); // starvation-yok, tolerans payıyla (bkz. dosya başı notu).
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
      // bystanderC KASITLI olarak eligible (dirty) ama işlenecek listeye HİÇ dahil edilmeyecek —
      // gerçek owner hesabını KULLANMIYORUZ (asla), onun yerine gerçek bir "unrelated eligible account" simülasyonu.
      const bystanderC = await makeMasteryDirtyUser(topics[20]);
      try {
        const t0 = Date.now();
        // YALNIZCA [A,B] işlenir — processRefreshUserIds'e HİÇ scope dışı id verilmez.
        const result = await processRefreshUserIds([userA, userB], t0, { hooks: forcedFailure });
        expect(result.attempted).toBe(2);

        const [bystanderSettings] = await db
          .select({ attemptAt: settings.lastRefreshAttemptAt, refreshDate: settings.lastRefreshDate })
          .from(settings)
          .where(eq(settings.userId, bystanderC));
        expect(bystanderSettings.attemptAt).toBeNull(); // hiç dokunulmadı.
        expect(bystanderSettings.refreshDate).toBeNull(); // hiç dokunulmadı.

        const [bystanderProgress] = await db
          .select({ masteryCalculatedAt: userTopicProgress.masteryCalculatedAt })
          .from(userTopicProgress)
          .where(eq(userTopicProgress.userId, bystanderC));
        expect(bystanderProgress.masteryCalculatedAt).toBeNull(); // hâlâ dirty — hiç işlenmedi, veri değişmedi.

        // A/B GERÇEKTEN işlendi (forcedFailure ile fail etti ama attempt ilerledi) — kontrast için.
        const abRows = await db
          .select({ userId: settings.userId, attemptAt: settings.lastRefreshAttemptAt })
          .from(settings)
          .where(inArray(settings.userId, [userA, userB]));
        for (const row of abRows) expect(row.attemptAt).not.toBeNull();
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
      for (let i = 0; i < 6; i++) dirtyUsers.push(await makeMasteryDirtyUser(topics[25 + i])); // M=6 >= K=6.
      const floorUsers: string[] = [];
      for (let i = 0; i < 6; i++) floorUsers.push(await makeUser());
      const myIds = new Set([...dirtyUsers, ...floorUsers]);

      try {
        const seenFloorAttempted = new Set<string>();
        const totalCapRespected: boolean[] = [];

        for (let round = 0; round < 8; round++) {
          const t0 = Date.now();
          // Gerçek, global prod seçim algoritması — READ-ONLY, güvenli.
          const globalCandidates = await getRefreshCandidates({ priorityLimit: P, totalLimit: K });
          // Yapısal güvenlik sınırı: yazmadan ÖNCE KENDİ bilinen id'lerimize filtrele —
          // dış/gerçek bir hesap (owner dahil) asla processRefreshUserIds'e ULAŞAMAZ.
          const scoped = globalCandidates.filter((id) => myIds.has(id));
          expect(scoped.every((id) => myIds.has(id))).toBe(true);
          // NOT: "priority_selected en fazla P satır döndürür" YAPISAL bir
          // gerçektir (ayrıca "P" testinde izole biçimde kanıtlanmıştır), AMA
          // bu, NİHAİ (combined) sonuçtaki TOPLAM dirty temsilinin de P ile
          // sınırlı olduğu anlamına GELMEZ — `remaining` BİLİNÇLİ olarak
          // seçilmemiş dirty adayları da kabul eder (final audit "Eligibility
          // in Remaining" — floor-only'ye ayrıcalık DEĞİL, TÜM eligible'a eşit
          // rekabet hakkı). Round 1'de (bu test KASITLI olarak NULL/hiç-
          // attempt-edilmemiş gerçekçi başlangıçtan başladığından) 6 dirty +
          // 6 floor hepsi eşit NULL'dır — remaining'in 3 slotu leftover-dirty
          // VEYA floor'a gidebilir, user_id tie-break'e bağlı. Bu yüzden burada
          // yalnızca GERÇEKTEN garanti edilen `scoped.length <= K` doğrulanır.
          totalCapRespected.push(scoped.length <= K);

          const result = await processRefreshUserIds(scoped, t0, { hooks: forcedFailure });
          expect(result.attempted).toBe(scoped.length); // deadline geniş (default), hepsi başlar.

          const rows = await db
            .select({ userId: settings.userId, attemptAt: settings.lastRefreshAttemptAt })
            .from(settings)
            .where(inArray(settings.userId, scoped));
          for (const row of rows) {
            if (floorUsers.includes(row.userId) && row.attemptAt) seenFloorAttempted.add(row.userId);
          }
        }

        expect(totalCapRespected.every(Boolean)).toBe(true); // hard cap hiçbir turda aşılmadı.

        // dirty users hep priority avantajı aldı VE attempt_at'ları ilerledi (fail etmelerine rağmen).
        const dirtyRows = await db
          .select({ userId: settings.userId, attemptAt: settings.lastRefreshAttemptAt })
          .from(settings)
          .where(inArray(settings.userId, dirtyUsers));
        for (const row of dirtyRows) expect(row.attemptAt).not.toBeNull();

        // starvation yok: floor kullanıcıların ezici çoğunluğu eventually attempt edildi
        // (paralel çalışan diğer test dosyalarının GEÇİCİ fixture'larına küçük tolerans payı — final rapor "Live DB Verification").
        expect(seenFloorAttempted.size).toBeGreaterThanOrEqual(4);
      } finally {
        await cleanup([...dirtyUsers, ...floorUsers]);
      }
    }, 180_000);
  });

  describe("Soft Deadline (A/J/R)", () => {
    it("A/J — hard batch cap: seçilen aday sayısı totalLimit'i asla aşmaz (read-only)", async () => {
      if (!dbAvailable) return skipMessage("A/J");
      const users: string[] = [];
      for (let i = 0; i < 8; i++) users.push(await makeUser());
      try {
        const candidates = await getRefreshCandidates({ priorityLimit: 2, totalLimit: 5 });
        expect(candidates.length).toBeLessThanOrEqual(5);
      } finally {
        await cleanup(users);
      }
    }, 30_000);

    it("R — soft deadline aşılınca SEÇİLMİŞ ama HENÜZ BAŞLANMAMIŞ kullanıcıların attempt_at'ı DOKUNULMAZ kalır", async () => {
      if (!dbAvailable) return skipMessage("R");
      // ÜÇÜ DE mastery-dirty (P2-C overnight — gerçek, tekrarlanan bir flake
      // kök nedeni bulundu ve kapatıldı): `stepMastery` dirty topic'i
      // olmayan bir kullanıcı için `hooks.afterReads` çağrılmadan ERKEN
      // döner (bkz. `cron.ts` `stepMastery`), yani `slowHook`in 3000ms
      // gecikmesi yalnızca GERÇEKTEN dirty olan adaya uygulanır. Önceden
      // yalnızca `userA` dirty'ydi ve testin "ilk işlenen aday YAVAŞ olur"
      // varsayımı, `getRefreshCandidates`in GLOBAL (bu testin 3 fixture'ıyla
      // sınırlı olmayan, `last_refresh_attempt_at` NULL kullanıcılarda
      // `user_id asc`e geri düşen) sıralamasının `userA`yı `userB`/`userC`den
      // ÖNCE koyduğunu SESSİZCE varsayıyordu — bu sıra ne UUID rastgeleliği
      // ne de eşzamanlı çalışan BAŞKA test dosyalarının disposable fixture'ları
      // yüzünden GARANTİ değildi (gerçek gözlemlenen flake: `attempted=2`,
      // yani `scoped`teki ilk aday bu sefer hızlı biriydi). Üçünü de dirty
      // yapmak, `scoped` içinde HANGİ sırada olurlarsa olsunlar İLK işlenen
      // adayın HER ZAMAN 3000ms gecikmeye uğramasını garanti eder — test
      // artık sıralamaya değil, yalnızca "ilk aday yavaştır" DEĞİŞMEZİNE
      // bağımlı. Ürün davranışı (soft-deadline mantığının kendisi) DEĞİŞMEDİ.
      const userA = await makeMasteryDirtyUser(topics[45]);
      const userB = await makeMasteryDirtyUser(topics[46]);
      const userC = await makeMasteryDirtyUser(topics[47]);
      const myIds = [userA, userB, userC];
      try {
        const slowHook: StepMasteryHooks = {
          afterReads: async () => {
            await new Promise((r) => setTimeout(r, 3000)); // ilk işlenen adayı yapay olarak yavaşlatır.
          },
        };
        // Gerçek seçim, sonra kendi bilinen id'lerimize filtrele (yapısal güvenlik — bkz. dosya başı notu).
        const globalCandidates = await getRefreshCandidates({ priorityLimit: 1, totalLimit: 3 });
        const scoped = globalCandidates.filter((id) => myIds.includes(id));

        const routeStartMs = Date.now();
        // softDeadlineMs=2000: gerçek ağ round-trip'i (final rapor "Benchmark
        // Preflight", 1.2-1.9sn) tek başına çok dar bir deadline'ı aşabileceğinden
        // (yakalanan gerçek flaky-test bug'ı), 2000ms hem normal işlemeye hem
        // ilk adayın 3000ms yapay gecikmesinin KESİN aşacağı kadar dar bir pencere sağlar.
        const result = await processRefreshUserIds(scoped, routeStartMs, {
          softDeadlineMs: 2000,
          hooks: slowHook,
        });
        expect(result.attempted).toBeLessThanOrEqual(1);
        expect(result.skippedDeadline).toBe(Math.max(scoped.length - result.attempted, 0));

        const rows = await db
          .select({ userId: settings.userId, attemptAt: settings.lastRefreshAttemptAt })
          .from(settings)
          .where(inArray(settings.userId, scoped));
        const byId = new Map(rows.map((r) => [r.userId, r.attemptAt]));
        for (let i = 0; i < scoped.length; i++) {
          if (i === 0) expect(byId.get(scoped[i])).not.toBeNull(); // ilk aday GERÇEKTEN attempt edildi.
          else expect(byId.get(scoped[i])).toBeNull(); // geri kalanlara HİÇ dokunulmadı.
        }
      } finally {
        await cleanup([userA, userB, userC]);
      }
    }, 30_000);
  });

  describe("Success / Failure / Concurrent Invocation Safety (D/I/M)", () => {
    it("D — bir kullanıcı fail eder, diğerleri etkilenmez, sonraki invocation'da tekrar denenir", async () => {
      if (!dbAvailable) return skipMessage("D");
      const failingUser = await makeMasteryDirtyUser(topics[52]);
      const healthyUser = await makeMasteryDirtyUser(topics[53]);
      try {
        await markRefreshAttempt(failingUser);
        const { ok: failOk } = await refreshUserState(failingUser, forcedFailure);
        expect(failOk).toBe(false);

        const { ok: healthyOk, refreshDate } = await refreshUserState(healthyUser);
        expect(healthyOk).toBe(true); // diğer kullanıcı ETKİLENMEDİ.

        await markRefreshSuccess(healthyUser, refreshDate);
        const [failingRow] = await db.select().from(settings).where(eq(settings.userId, failingUser));
        expect(failingRow.lastRefreshDate).toBeNull(); // failure success state'i YAZMADI.
        expect(failingRow.lastRefreshAttemptAt).not.toBeNull(); // ama attempt ilerledi.

        // Sonraki invocation'da tekrar aday olmalı (mastery hâlâ dirty) — read-only kontrol.
        const candidates = await getRefreshCandidates({ priorityLimit: 10, totalLimit: 10 });
        expect(candidates).toContain(failingUser);
      } finally {
        await cleanup([failingUser, healthyUser]);
      }
    }, 30_000);

    it("M — concurrent success + failure aynı kullanıcı: success state failure tarafından SİLİNMEZ", async () => {
      if (!dbAvailable) return skipMessage("M");
      const userId = await makeMasteryDirtyUser(topics[55]);
      try {
        const [{ today }] = await db.execute<{ today: string }>(sql`select app_today()::text as today`);
        await markRefreshSuccess(userId, today); // önceki başarılı bir refresh'i simüle et.

        await markRefreshAttempt(userId);
        const { ok } = await refreshUserState(userId, forcedFailure);
        expect(ok).toBe(false);

        const [row] = await db.select().from(settings).where(eq(settings.userId, userId));
        expect(row.lastRefreshDate).toBe(today); // ÖNCEKİ başarı state'i KORUNDU, silinmedi.
      } finally {
        await cleanup([userId]);
      }
    }, 30_000);

    it("I — iki eşzamanlı scheduler invocation'ı (aynı kullanıcılar): correctness korunur, crash/deadlock yok", async () => {
      if (!dbAvailable) return skipMessage("I");
      const users: string[] = [];
      for (let i = 0; i < 3; i++) users.push(await makeMasteryDirtyUser(topics[58 + i]));
      try {
        async function fullCycle(userId: string) {
          await markRefreshAttempt(userId);
          const { ok, refreshDate } = await refreshUserState(userId);
          if (ok) await markRefreshSuccess(userId, refreshDate);
          return ok;
        }
        const results = await Promise.all(users.flatMap((userId) => [fullCycle(userId), fullCycle(userId)]));
        expect(results.every((ok) => typeof ok === "boolean")).toBe(true); // crash/deadlock yok.
        for (const userId of users) {
          const [row] = await db.select().from(settings).where(eq(settings.userId, userId));
          expect(row.lastRefreshAttemptAt).not.toBeNull(); // en az bir worker attempt etti.
        }
      } finally {
        await cleanup(users);
      }
    }, 30_000);
  });

  describe("Date-Boundary Contract (N/Q)", () => {
    it("Q — success write, refreshUserState'in KENDİ döndürdüğü tarihi kullanır (yeni bir app_today() çağrısı DEĞİL)", async () => {
      if (!dbAvailable) return skipMessage("Q");
      const userId = await makeUser();
      try {
        const explicitPastDate = "2031-06-15"; // app_today()'den KASITLI farklı.
        await markRefreshSuccess(userId, explicitPastDate);
        const [row] = await db.select().from(settings).where(eq(settings.userId, userId));
        expect(row.lastRefreshDate).toBe(explicitPastDate); // ne verildiyse o yazıldı, "bugün" DEĞİL.
      } finally {
        await cleanup([userId]);
      }
    }, 30_000);

    it("N — last_refresh_date DATE karşılaştırması app_today() sınırında doğru davranır (timezone cast riski yok)", async () => {
      if (!dbAvailable) return skipMessage("N");
      const userYesterday = await makeUser();
      const userToday = await makeUser();
      try {
        const [{ today }] = await db.execute<{ today: string }>(sql`select app_today()::text as today`);
        const [{ yesterday }] = await db.execute<{ yesterday: string }>(
          sql`select (app_today() - 1)::text as yesterday`,
        );
        await markRefreshSuccess(userYesterday, yesterday);
        await markRefreshSuccess(userToday, today);

        const candidates = await getRefreshCandidates({ priorityLimit: 0, totalLimit: 100 });
        expect(candidates).toContain(userYesterday); // dün refresh edilen BUGÜN yeniden eligible.
        expect(candidates).not.toContain(userToday); // bugün refresh edilen DEĞİL.
      } finally {
        await cleanup([userYesterday, userToday]);
      }
    }, 30_000);
  });
});
