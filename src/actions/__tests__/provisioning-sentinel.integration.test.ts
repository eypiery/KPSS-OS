import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { profiles, programDays, settings, tasks } from "@/db/schema";
import {
  ProvisioningIntegrityError,
  ensureProgramProvisioned,
  isProvisioningComplete,
} from "@/application/program-provisioning";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * P1-Eb — bu dosya P1-F'in `program-provisioning.integration.test.ts`'ini
 * DEĞİŞTİRMEZ (kullanıcı talimatı), yalnızca P1-Eb'de eklenen iki YENİ
 * yüzeyi kapsar:
 *  1. `isProvisioningComplete` sentinel'i — `ensureProgramProvisionedCore`'un
 *     KENDİ "already_provisioned" (tek gerçek no-op) dalıyla birebir
 *     eşleştiğinin kanıtı (AppLayout recovery perf optimizasyonunun
 *     doğruluk temeli).
 *  2. Provisioning başarısız olduğunda (`ProvisioningIntegrityError`)
 *     `auth.users`/`profiles`'ın DOKUNULMADAN kaldığının kanıtı — confirm
 *     route'un "kullanıcıyı asla silme" sözleşmesinin DB-seviyesi temeli.
 *
 * P1-G Exit Gate #1 — bu dosyanın ESKİ ham-SQL `createTestAuthUser`/
 * `deleteTestAuthUser` deseni (bkz. git geçmişi) `@/db/__tests__/test-db`'nin
 * canonical Admin-API helper'ına konsolide edildi — repo genelinde TEK
 * strateji (ham `INSERT/DELETE INTO auth.users` artık hiçbir dosyada yok).
 */

async function cleanup(userId: string) {
  await db.delete(tasks).where(eq(tasks.userId, userId));
  await db.delete(programDays).where(eq(programDays.userId, userId));
  await db.delete(settings).where(eq(settings.userId, userId));
}

let dbAvailable = false;

describe("isProvisioningComplete — ensureProgramProvisionedCore'un tek no-op dalıyla eşdeğerliği", () => {
  // Dosya-scope GERÇEK auth kullanıcısı — eskiden her `it()` kendi
  // `randomUUID()` kimliğini üretiyordu; testler arası izolasyon zaten
  // `afterEach`in VERİ temizliğiyle sağlanıyordu, tek gerçek kimlik yeterli.
  let userId: string;

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    userId = await createTestAuthUser();
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    await deleteTestAuthUser(userId).catch(() => {});
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    await cleanup(userId);
  });

  it("hiçbir şey yoksa false döner", async () => {
    if (!dbAvailable) return skipMessage("sentinel — boş hesap");

    const complete = await withRlsDb(userId, (tx) => isProvisioningComplete(tx, userId));
    expect(complete).toBe(false);
  });

  it("yalnızca settings varsa (program_days yok) false döner — çekirdek yine de generateProgramSlice çağırırdı", async () => {
    if (!dbAvailable) return skipMessage("sentinel — yalnızca settings");
    await db.insert(settings).values({
      userId,
      examDate: "2026-10-04",
      targetNetTotal: "90.00",
      targetNets: {},
      dailyReviewCap: 40,
      srDebtThreshold: 15,
      theme: "dark",
    });

    const complete = await withRlsDb(userId, (tx) => isProvisioningComplete(tx, userId));
    expect(complete).toBe(false);
  });

  it("yalnızca program_days varsa (settings yok) false döner — çekirdek yine de createDefaultSettings çağırırdı", async () => {
    if (!dbAvailable) return skipMessage("sentinel — yalnızca program_days");
    await db.insert(programDays).values({ userId, date: "2026-08-01", dayNumber: 1, phase: "temel" });

    const complete = await withRlsDb(userId, (tx) => isProvisioningComplete(tx, userId));
    expect(complete).toBe(false);
  });

  it("hem settings hem program_days varsa true döner — çekirdeğin GERÇEK tek no-op koşulu", async () => {
    if (!dbAvailable) return skipMessage("sentinel — tam provizyonlu");
    await db.insert(programDays).values({ userId, date: "2026-08-01", dayNumber: 1, phase: "temel" });
    await db.insert(settings).values({
      userId,
      examDate: "2026-10-04",
      targetNetTotal: "90.00",
      targetNets: {},
      dailyReviewCap: 40,
      srDebtThreshold: 15,
      theme: "dark",
    });

    const complete = await withRlsDb(userId, (tx) => isProvisioningComplete(tx, userId));
    expect(complete).toBe(true);

    // Kanıt: sentinel true dediğinde çekirdek GERÇEKTEN "already_provisioned"
    // (no-op) döner — iki mekanizma birbirinden bağımsız test edilse de
    // aynı sonuca varır.
    const status = await withRlsDb(userId, (tx) => ensureProgramProvisioned(tx, userId));
    expect(status).toBe("already_provisioned");
  });
});

describe("Provisioning başarısızlığı — auth.users/profiles dokunulmadan kalır (confirm route sözleşmesi)", () => {
  let userId: string | null = null;
  let otherOwnerId: string | null = null;

  afterEach(async () => {
    if (!dbAvailable) return;
    if (userId) {
      await db.delete(tasks).where(eq(tasks.userId, userId));
      await deleteTestAuthUser(userId).catch(() => {});
    }
    if (otherOwnerId) {
      await db.delete(programDays).where(eq(programDays.userId, otherOwnerId));
      await deleteTestAuthUser(otherOwnerId).catch(() => {});
    }
    userId = null;
    otherOwnerId = null;
  });

  it("ProvisioningIntegrityError fırlatıldığında auth.users VE profiles satırı silinmez/bozulmaz; tekrar çağrı da güvenli biçimde aynı şekilde başarısız olur", async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return skipMessage("provisioning failure — user/profile safety");

    userId = await createTestAuthUser();
    // Gerçek bir program_days sahibi gerekiyor (FK) — bu da gerçek bir auth
    // kullanıcısı olmalı (P1-G Exit Gate #1 sonrası fake UUID FK'yi ihlal eder).
    otherOwnerId = await createTestAuthUser();

    // P1-F'in kendi invalid_existing_state deseniyle birebir aynı anomali
    // kurulumu: tasks.user_id ≠ kendi program_day'inin user_id'si.
    const [otherDay] = await db
      .insert(programDays)
      .values({ userId: otherOwnerId, date: "2030-06-01", dayNumber: 1, phase: "temel" })
      .returning({ id: programDays.id });
    await db.insert(tasks).values({ userId, programDayId: otherDay.id, type: "tekrar", title: "orphan", sortOrder: 1 });

    // Trigger'ın gerçekten profil oluşturduğunu doğrula (confirm route'un
    // varsaydığı ön-koşul).
    const [profileBefore] = await db.select().from(profiles).where(eq(profiles.userId, userId));
    expect(profileBefore).toBeDefined();

    // 1. çağrı — throw beklenir (route'un try/catch'inin gördüğü hata).
    await expect(withRlsDb(userId, (tx) => ensureProgramProvisioned(tx, userId!))).rejects.toThrow(
      ProvisioningIntegrityError,
    );

    const [userRow1] = await db.execute<{ id: string }>(sql`select id from auth.users where id = ${userId}::uuid`);
    expect(userRow1).toBeDefined();
    const [profileAfter1] = await db.select().from(profiles).where(eq(profiles.userId, userId));
    expect(profileAfter1).toEqual(profileBefore);

    // 2. çağrı (RECOVERY'nin bir sonraki render'daki denemesi) — anomali
    // kalıcı olduğundan yine güvenli biçimde aynı şekilde başarısız olur;
    // kullanıcı/profil YİNE dokunulmadan kalır (sessiz onarım YOK — bilinçli
    // tasarım, bkz. program-provisioning.ts).
    await expect(withRlsDb(userId, (tx) => ensureProgramProvisioned(tx, userId!))).rejects.toThrow(
      ProvisioningIntegrityError,
    );

    const [userRow2] = await db.execute<{ id: string }>(sql`select id from auth.users where id = ${userId}::uuid`);
    expect(userRow2).toBeDefined();
    const [profileAfter2] = await db.select().from(profiles).where(eq(profiles.userId, userId));
    expect(profileAfter2).toEqual(profileBefore);

    // settings de asla yazılmamış olmalı (rollback — P1-F'in kendi assertion'ıyla tutarlı).
    const [settingsRow] = await db.select().from(settings).where(eq(settings.userId, userId));
    expect(settingsRow).toBeUndefined();
  });
});
