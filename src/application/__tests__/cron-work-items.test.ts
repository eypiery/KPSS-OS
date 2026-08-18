import { describe, expect, it, vi } from "vitest";
import {
  decideCloseDayStatus,
  decideNightlyRunStatus,
  processWorkItems,
  type CloseDayResult,
  type PendingWorkItem,
} from "@/application/cron";

/**
 * P1-G correctness audit — bu iki fonksiyon BİLEREK saf/DB'siz test
 * edilebilir tutuldu (bkz. cron.ts `decideCloseDayStatus`/`processWorkItems`
 * yorumları):
 *
 *   - `decideCloseDayStatus`: seal-gating KARARININ kendisi (carryoverOk/
 *     snapshotOk/sealOk → "closed"|"not_closed"). Gerçek Postgres'te 3 ayrı
 *     adımı bağımsız olarak başarısız kılacak izole hatalar üretmek
 *     kırılgan/gerçekçi olmayan test-hack'leri gerektirirdi (ör. bozuk
 *     tarih string'i HER İKİ adımı da aynı anda etkiler); bu yüzden KARAR
 *     MANTIĞI kendisi doğrudan test edilir, adımların HATAYI `false`'a
 *     çeviren sarmalayıcısı (`runStepSafelyWithStatus`) ise bu dosyanın
 *     onlarca yıllık öncülü `runStepSafely` ile aynı, zaten kanıtlanmış
 *     try/catch deseni.
 *   - `processWorkItems`: aynı-kullanıcı bağımlılık atlama mantığı —
 *     enjekte edilen sahte `closeFn` ile gerçek DB'ye hiç dokunmadan
 *     deterministik olarak doğrulanır.
 */

describe("decideCloseDayStatus — seal gating karar tablosu", () => {
  it("carryover FAIL → not_closed (snapshot/seal denenmemiş olsa bile)", () => {
    expect(decideCloseDayStatus(false, true, true)).toBe("not_closed");
  });

  it("snapshot FAIL → not_closed", () => {
    expect(decideCloseDayStatus(true, false, true)).toBe("not_closed");
  });

  it("carryover+snapshot OK ama seal FAIL → not_closed", () => {
    expect(decideCloseDayStatus(true, true, false)).toBe("not_closed");
  });

  it("carryover+snapshot+seal hepsi OK → closed", () => {
    expect(decideCloseDayStatus(true, true, true)).toBe("closed");
  });
});

describe("processWorkItems — aynı-kullanıcı bağımlılık izolasyonu (Faz 9)", () => {
  it("bir kullanıcının D günü not_closed dönerse D+1 çalıştırılmaz (skippedDependency); diğer kullanıcı etkilenmez", async () => {
    const items: PendingWorkItem[] = [
      { userId: "user-a", closingDate: "2026-08-10" }, // fail
      { userId: "user-a", closingDate: "2026-08-11" }, // bağımlılık nedeniyle atlanmalı — hiç çağrılmamalı
      { userId: "user-b", closingDate: "2026-08-11" }, // etkilenmemeli
    ];

    const calls: string[] = [];
    const closeFn = vi.fn(async (userId: string, closingDate: string): Promise<CloseDayResult> => {
      calls.push(`${userId}:${closingDate}`);
      if (userId === "user-a" && closingDate === "2026-08-10") return { status: "not_closed" };
      return { status: "closed" };
    });

    const result = await processWorkItems(items, closeFn);

    expect(result).toEqual({ closed: 1, failed: 1, skippedDependency: 1 });
    // user-a'nın D+1'i (2026-08-11) HİÇ ÇAĞRILMAMIŞ olmalı.
    expect(calls).toEqual(["user-a:2026-08-10", "user-b:2026-08-11"]);
  });

  it("bir kullanıcının ilk günü başarılıysa sonraki günü normal çalışır", async () => {
    const items: PendingWorkItem[] = [
      { userId: "user-a", closingDate: "2026-08-10" },
      { userId: "user-a", closingDate: "2026-08-11" },
    ];
    const closeFn = vi.fn(async (): Promise<CloseDayResult> => ({ status: "closed" }));

    const result = await processWorkItems(items, closeFn);

    expect(result).toEqual({ closed: 2, failed: 0, skippedDependency: 0 });
    expect(closeFn).toHaveBeenCalledTimes(2);
  });

  it("boş work-item listesi → hepsi 0", async () => {
    const closeFn = vi.fn(async (): Promise<CloseDayResult> => ({ status: "closed" }));
    const result = await processWorkItems([], closeFn);
    expect(result).toEqual({ closed: 0, failed: 0, skippedDependency: 0 });
    expect(closeFn).not.toHaveBeenCalled();
  });
});

/**
 * P1-G Exit Gate #3 (final hardening turu) — `decideNightlyRunStatus`
 * `decideCloseDayStatus` ile AYNI ilke gereği saf/DB'siz test edilir.
 * Yakalanan gerçek regresyon (final rapor "Deadline Status Fix"): eski
 * `selected===0 && attempted===0` koşulu, soft-deadline'ın adayları hiç
 * BAŞLATAMADAN atladığı (`skippedDeadline>0`) durumu yanlışlıkla "empty"
 * sayıyordu — gerçek refresh işi VARDI, yalnızca zaman bütçesi yetmedi.
 */
describe("decideNightlyRunStatus — route yanıt durumu karar tablosu", () => {
  it("hiçbir iş yok (close=0, refresh attempt=0, skippedDeadline=0) → empty", () => {
    expect(
      decideNightlyRunStatus({ selected: 0, closeFailed: 0, attempted: 0, refreshFailed: 0, skippedDeadline: 0 }),
    ).toBe("empty");
  });

  it("close work var, refresh yok → complete (empty DEĞİL)", () => {
    expect(
      decideNightlyRunStatus({ selected: 3, closeFailed: 0, attempted: 0, refreshFailed: 0, skippedDeadline: 0 }),
    ).toBe("complete");
  });

  it("REGRESYON: close=0, refresh attempt=0 AMA skippedDeadline>0 → partial, ASLA empty DEĞİL", () => {
    expect(
      decideNightlyRunStatus({ selected: 0, closeFailed: 0, attempted: 0, refreshFailed: 0, skippedDeadline: 2 }),
    ).toBe("partial");
  });

  it("close FAIL > 0 → partial", () => {
    expect(
      decideNightlyRunStatus({ selected: 1, closeFailed: 1, attempted: 0, refreshFailed: 0, skippedDeadline: 0 }),
    ).toBe("partial");
  });

  it("refresh FAIL > 0 → partial", () => {
    expect(
      decideNightlyRunStatus({ selected: 0, closeFailed: 0, attempted: 2, refreshFailed: 1, skippedDeadline: 0 }),
    ).toBe("partial");
  });

  it("her şey başarılı, hiç skip/fail yok → complete", () => {
    expect(
      decideNightlyRunStatus({ selected: 2, closeFailed: 0, attempted: 3, refreshFailed: 0, skippedDeadline: 0 }),
    ).toBe("complete");
  });
});
