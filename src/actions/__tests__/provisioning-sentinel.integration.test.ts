import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { programDays, settings, tasks } from "@/db/schema/legacy";
import { ensureProgramProvisioned, isProvisioningComplete } from "@/application/program-provisioning";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * P1-Eb — bu dosya P1-F'in `program-provisioning.integration.test.ts`'ini
 * DEĞİŞTİRMEZ (kullanıcı talimatı), yalnızca P1-Eb'de eklenen `isProvisioningComplete`
 * sentinel'ini kapsar — `ensureProgramProvisionedCore`'un KENDİ
 * "already_provisioned" (tek gerçek no-op) dalıyla birebir eşleştiğinin
 * kanıtı (AppLayout recovery perf optimizasyonunun doğruluk temeli).
 *
 * P1-G Exit Gate #1 — bu dosyanın ESKİ ham-SQL `createTestAuthUser`/
 * `deleteTestAuthUser` deseni (bkz. git geçmişi) `@/db/__tests__/test-db`'nin
 * canonical Admin-API helper'ına konsolide edildi — repo genelinde TEK
 * strateji (ham `INSERT/DELETE INTO auth.users` artık hiçbir dosyada yok).
 *
 * P1-G Exit Gate #1 (migration 0026) — "Provisioning başarısızlığı —
 * auth.users/profiles dokunulmadan kalır" describe bloğu KALDIRILDI: o test
 * `ProvisioningIntegrityError`'ı (program-provisioning.ts'in TEK throw
 * koşulu: bir userId için program_days=0 iken tasks>0) "task.user_id ≠ kendi
 * program_day'inin user_id'si" ile kuruyordu. 0026'nın composite
 * `tasks_program_day_id_user_id_fk`'si (MATCH SIMPLE + program_day_id NOT
 * NULL + parent-side NO ACTION) bu anomaliyi artık INSERT/DELETE
 * seviyesinde yapısal olarak imkânsız kılıyor — bkz.
 * `src/db/__tests__/referential-integrity.integration.test.ts` (composite FK reddi zaten
 * orada test ediliyor, burada suni bypass ile tekrarlanmıyor).
 * `ProvisioningIntegrityError` kodu KALDIRILMADI — ayrı bir dead-code
 * cleanup borcu olarak not edildi.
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
