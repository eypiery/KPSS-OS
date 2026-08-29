import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  tryConnect,
} from "@/db/__tests__/test-db";
import { assertAiRateLimit, checkAndConsumeAiRateLimit } from "../rate-limit";
import { AiRateLimitedError } from "../errors";
import { startAiTestHarness, type AiHarness } from "@/test/ai-integration-harness";

let dbAvailable = false;
let userA: string;
let userB: string;
let userC: string;
let h: AiHarness;

beforeAll(async () => {
  const s = await tryConnect();
  dbAvailable = s !== null;
  if (!dbAvailable) return;
  await s?.end({ timeout: 1 });

  h = await startAiTestHarness();
  userA = await createTestAuthUser();
  userB = await createTestAuthUser();
  userC = await createTestAuthUser();
});

afterAll(async () => {
  if (h) await h.close();
  if (!dbAvailable) return;

  if (userA) await deleteTestAuthUser(userA).catch(() => {});
  if (userB) await deleteTestAuthUser(userB).catch(() => {});
  if (userC) await deleteTestAuthUser(userC).catch(() => {});
});

describe("AI Coach Rate Limiting Integration Tests", () => {
  it("dakika başına 5 istek hakkını doğru sayar ve 6. istekte hız sınırını uygular", async () => {
    if (!dbAvailable) return;

    // İlk 5 istek başarılı olmalıdır
    for (let i = 1; i <= 5; i++) {
      const res = await checkAndConsumeAiRateLimit(userA);
      expect(res.allowed).toBe(true);
    }

    // 6. istek reddedilmelidir
    const sixthRes = await checkAndConsumeAiRateLimit(userA);
    expect(sixthRes.allowed).toBe(false);
    expect(sixthRes.retryAfterSeconds).toBe(60);

    // assertAiRateLimit AiRateLimitedError fırlatmalıdır
    await expect(assertAiRateLimit(userA)).rejects.toThrow(AiRateLimitedError);
  });

  it("kullanıcı kotaları birbirinden tamamen yalıtılmıştır", async () => {
    if (!dbAvailable) return;

    // User A kotasını tüketmiş olsa bile User B'nin ilk isteği başarılı olmalıdır
    const resB = await checkAndConsumeAiRateLimit(userB);
    expect(resB.allowed).toBe(true);
  });

  it("eşzamanlı (concurrent) yarış durumunda hız sınırı kesinlikle delinemez", async () => {
    if (!dbAvailable) return;

    // 10 adet eşzamanlı istek aynı anda gönderilir
    const burstCount = 10;
    const promises = Array.from({ length: burstCount }, () =>
      checkAndConsumeAiRateLimit(userC),
    );

    const results = await Promise.all(promises);

    const allowedCount = results.filter((r) => r.allowed).length;
    const rejectedCount = results.filter((r) => !r.allowed).length;

    // Tam olarak izin verilen kota (5) kadar başarılı olmalı, geri kalanlar (5) reddedilmelidir
    expect(allowedCount).toBe(5);
    expect(rejectedCount).toBe(5);
    expect(allowedCount + rejectedCount).toBe(burstCount);

    // Reddedilen isteklerin hepsi bekleme süresi içermelidir
    for (const rejected of results.filter((r) => !r.allowed)) {
      expect(rejected.retryAfterSeconds).toBe(60);
    }
  });
});
