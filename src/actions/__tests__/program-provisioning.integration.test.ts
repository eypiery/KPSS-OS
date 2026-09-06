import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { programDays, settings, subjects, tasks, topics, userTopicProgress } from "@/db/schema/legacy";
import {
  EXAM_DATE,
  PROGRAM_FIRST_DATE,
  ensureProgramProvisionedCore,
  readMasterProgramJson,
} from "@/application/program-provisioning";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * P1-F — Seçenek C (fixed exam date + calendar slice). Sabit 82/399
 * varsayımı YOK: beklenen gün/görev sayısı her testte gerçek
 * `master-program-v3.json`'dan dinamik hesaplanır (aynı dosya, üretim
 * kodunun okuduğu kaynakla birebir).
 */
function expectedSlice(provisioningDate: string) {
  const startDate = provisioningDate < PROGRAM_FIRST_DATE ? PROGRAM_FIRST_DATE : provisioningDate;
  if (startDate > EXAM_DATE) return { startDate, dayCount: 0, taskCount: 0 };
  const data = readMasterProgramJson();
  const days = data.days.filter((d) => d.date >= startDate && d.date <= EXAM_DATE);
  const taskCount = days.reduce((sum, d) => sum + d.tasks.length, 0);
  return { startDate, dayCount: days.length, taskCount };
}

async function cleanup(userId: string) {
  await db.delete(tasks).where(eq(tasks.userId, userId));
  await db.delete(programDays).where(eq(programDays.userId, userId));
  await db.delete(settings).where(eq(settings.userId, userId));
}

let dbAvailable = false;

describe("ensureProgramProvisionedCore — Seçenek C slice (dinamik beklenti)", () => {
  // P1-G Exit Gate #1 — dosya-scope GERÇEK auth kullanıcıları (Admin API,
  // beforeAll'da bir kez oluşturulur). Eskiden her `it()` kendi `randomUUID()`
  // kimliğini üretiyordu; bu artık gereksizdi — testler arası izolasyon
  // ZATEN `afterEach`'in VERİ temizliğiyle sağlanıyordu (kimliğin kendisiyle
  // değil), bu yüzden tek gerçek kimliği güvenle yeniden kullanabiliriz.
  // `otherUserId` yalnızca "two-user isolation" testinde ikinci bağımsız
  // kimlik olarak kullanılır.
  let userId: string;
  let otherUserId: string;

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    userId = await createTestAuthUser();
    otherUserId = await createTestAuthUser();
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    await deleteTestAuthUser(userId).catch(() => {});
    await deleteTestAuthUser(otherUserId).catch(() => {});
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    await cleanup(userId);
    await cleanup(otherUserId);
  });

  it("provisioningDate < ilk gün (2026-06-01) → tam program (82 gün, ilk gün 2026-07-15'e kenetlenir)", async () => {
    if (!dbAvailable) return skipMessage("provisioning — 2026-06-01");
    const expected = expectedSlice("2026-06-01");

    const status = await withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-06-01"));
    expect(status).toBe("provisioned");

    const days = await db.select({ date: programDays.date }).from(programDays).where(eq(programDays.userId, userId));
    const taskRows = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.userId, userId));
    expect(days).toHaveLength(expected.dayCount);
    expect(taskRows).toHaveLength(expected.taskCount);
    expect(days.map((d) => d.date).sort()[0]).toBe(PROGRAM_FIRST_DATE);
  });

  it("provisioningDate = ilk gün (2026-07-15) → tam program", async () => {
    if (!dbAvailable) return skipMessage("provisioning — 2026-07-15");
    const expected = expectedSlice("2026-07-15");

    const status = await withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-07-15"));
    expect(status).toBe("provisioned");

    const days = await db.select().from(programDays).where(eq(programDays.userId, userId));
    expect(days).toHaveLength(expected.dayCount);
  });

  it("provisioningDate = bugün (2026-08-17) → dinamik slice, geçmiş gün YOK", async () => {
    if (!dbAvailable) return skipMessage("provisioning — 2026-08-17");
    const expected = expectedSlice("2026-08-17");

    const status = await withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-08-17"));
    expect(status).toBe("provisioned");

    const days = await db.select({ date: programDays.date }).from(programDays).where(eq(programDays.userId, userId));
    expect(days).toHaveLength(expected.dayCount);
    expect(days.every((d) => d.date >= "2026-08-17")).toBe(true); // geçmiş gün üretilmedi
    expect(days.map((d) => d.date).sort()[0]).toBe("2026-08-17");
  });

  it("provisioningDate = sınav günü (2026-10-04) → yalnızca sınav günü, 0 görev", async () => {
    if (!dbAvailable) return skipMessage("provisioning — 2026-10-04");
    const expected = expectedSlice("2026-10-04");

    const status = await withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-10-04"));
    expect(status).toBe("provisioned");

    const days = await db.select().from(programDays).where(eq(programDays.userId, userId));
    const taskRows = await db.select().from(tasks).where(eq(tasks.userId, userId));
    expect(days).toHaveLength(expected.dayCount);
    expect(taskRows).toHaveLength(expected.taskCount);
  });

  it("idempotency — ikinci çağrı satır sayısını değiştirmez, 'already_provisioned' döner", async () => {
    if (!dbAvailable) return skipMessage("provisioning — idempotency");

    const first = await withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-08-17"));
    expect(first).toBe("provisioned");
    const daysAfterFirst = await db.select().from(programDays).where(eq(programDays.userId, userId));

    const second = await withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-08-17"));
    expect(second).toBe("already_provisioned");
    const daysAfterSecond = await db.select().from(programDays).where(eq(programDays.userId, userId));
    expect(daysAfterSecond).toHaveLength(daysAfterFirst.length);
  });

  it("concurrent same-user provisioning — Promise.all ile iki eşzamanlı çağrı, tek tutarlı sonuç", async () => {
    if (!dbAvailable) return skipMessage("provisioning — concurrency");
    const expected = expectedSlice("2026-08-17");

    const [statusA, statusB] = await Promise.all([
      withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-08-17")),
      withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-08-17")),
    ]);
    expect([statusA, statusB].sort()).toEqual(["already_provisioned", "provisioned"]);

    const days = await db.select().from(programDays).where(eq(programDays.userId, userId));
    expect(days).toHaveLength(expected.dayCount); // duplicate YOK
  });

  it("two-user isolation — iki kullanıcı bağımsız provision edilir, çapraz veri yok", async () => {
    if (!dbAvailable) return skipMessage("provisioning — two-user isolation");

    await withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-07-15"));
    await withRlsDb(otherUserId, (tx) => ensureProgramProvisionedCore(tx, otherUserId, "2026-08-17"));

    const daysA = await db.select().from(programDays).where(eq(programDays.userId, userId));
    const daysB = await db.select().from(programDays).where(eq(programDays.userId, otherUserId));
    expect(daysA).toHaveLength(expectedSlice("2026-07-15").dayCount);
    expect(daysB).toHaveLength(expectedSlice("2026-08-17").dayCount);
  });

  it("settings var, program_days yok → settings KORUNUR (ezilmez), program yine de üretilir", async () => {
    if (!dbAvailable) return skipMessage("provisioning — existing settings preserved");
    await db.insert(settings).values({
      userId,
      examDate: "2027-01-01", // BİLEREK farklı — provisioning bunu asla değiştirmemeli
      targetNetTotal: "42.00",
      targetNets: {},
      theme: "light",
    });

    const status = await withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-08-17"));
    expect(status).toBe("provisioned"); // program_days=0 idi, gerçek fresh sayıldı

    const [row] = await db.select().from(settings).where(eq(settings.userId, userId));
    expect(row.examDate).toBe("2027-01-01"); // DOKUNULMADI
    expect(row.theme).toBe("light"); // DOKUNULMADI

    const days = await db.select().from(programDays).where(eq(programDays.userId, userId));
    expect(days.length).toBeGreaterThan(0); // program yine de üretildi
  });

  it("mevcut program_days var (kullanıcı/import sahipli) → hiçbir master gün/görev EKLENMEZ", async () => {
    if (!dbAvailable) return skipMessage("provisioning — existing program preserved");
    const [customDay] = await db
      .insert(programDays)
      .values({ userId, date: "2030-01-01", dayNumber: 1, phase: "temel" })
      .returning({ id: programDays.id });

    const status = await withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-08-17"));
    expect(status).toBe("existing_program_preserved"); // settings yoktu, o oluşturuldu; program dokunulmadı

    const days = await db.select().from(programDays).where(eq(programDays.userId, userId));
    expect(days).toHaveLength(1); // hâlâ yalnızca custom gün
    expect(days[0].id).toBe(customDay.id);
    expect(days[0].date).toBe("2030-01-01"); // master-program tarihleri EKLENMEDİ

    const [row] = await db.select().from(settings).where(eq(settings.userId, userId));
    expect(row).toBeDefined(); // eksik olan settings tamamlandı
  });

  it("mevcut custom/imported tasks var → dokunulmaz (program_days de var olduğu sürece)", async () => {
    if (!dbAvailable) return skipMessage("provisioning — existing tasks untouched");
    const [customDay] = await db
      .insert(programDays)
      .values({ userId, date: "2030-01-01", dayNumber: 1, phase: "temel" })
      .returning({ id: programDays.id });
    const [customTask] = await db
      .insert(tasks)
      .values({ userId, programDayId: customDay.id, type: "tekrar", title: "custom", sortOrder: 1 })
      .returning({ id: tasks.id });

    const status = await withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-08-17"));
    expect(status).toBe("existing_program_preserved"); // program_days>0 zaten var; settings yoktu, o tamamlandı

    const taskRows = await db.select().from(tasks).where(eq(tasks.userId, userId));
    expect(taskRows).toHaveLength(1);
    expect(taskRows[0].id).toBe(customTask.id);
  });

  // P1-G Exit Gate #1 (migration 0026) sonrası kaldırıldı: bu test
  // "tasks.user_id ≠ kendi program_day'inin user_id'si" anomalisini
  // `db.insert(tasks).values({ userId, programDayId: otherDay.id, ... })`
  // ile kurup ProvisioningIntegrityError'ın rollback ettiğini doğruluyordu.
  // 0026'nın composite `tasks_program_day_id_user_id_fk`'si
  // (program_day_id, user_id) → program_days(id, user_id), MATCH SIMPLE +
  // program_day_id NOT NULL — bu anomaliyi artık INSERT ANINDA reddediyor;
  // kurulum adımının kendisi FK ihlaliyle patlıyor, `ensureProgramProvisionedCore`
  // hiç çağrılamıyor. Genel olarak: bir userId için ≥1 task varsa, composite
  // FK + parent-side NO ACTION nedeniyle o userId için ≥1 program_days'in
  // var olması artık matematiksel garanti — yani `programDaysCount===0 &&
  // initialTasksCount>0` (ProvisioningIntegrityError'ın TEK throw koşulu,
  // program-provisioning.ts) DB seviyesinde yapısal olarak imkânsız hale
  // geldi. Aynı yapısal garanti composite FK reddi olarak zaten
  // `src/db/__tests__/referential-integrity.integration.test.ts`'de test ediliyor —
  // burada suni bir bypass ile tekrarlamıyoruz. `ProvisioningIntegrityError`
  // kodu KALDIRILMADI (artık ulaşılamaz bir dal olsa da production'da
  // duruyor) — ayrı bir dead-code cleanup borcu olarak not edildi.

  it("global subjects/topics değişmez", async () => {
    if (!dbAvailable) return skipMessage("provisioning — global catalog untouched");
    const subjectCountBefore = (await db.select().from(subjects)).length;
    const topicCountBefore = (await db.select().from(topics)).length;

    await withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-08-17"));

    expect((await db.select().from(subjects)).length).toBe(subjectCountBefore);
    expect((await db.select().from(topics)).length).toBe(topicCountBefore);
  });

  it("user_topic_progress hâlâ lazy — provisioning 0 satır oluşturur", async () => {
    if (!dbAvailable) return skipMessage("provisioning — user_topic_progress lazy");

    await withRlsDb(userId, (tx) => ensureProgramProvisionedCore(tx, userId, "2026-08-17"));

    const rows = await db.select().from(userTopicProgress).where(eq(userTopicProgress.userId, userId));
    expect(rows).toHaveLength(0);
  });
});
