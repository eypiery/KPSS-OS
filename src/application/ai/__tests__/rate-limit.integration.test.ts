import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { aiCoachRateLimits } from "@/db/schema/ai-coach";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  tryConnect,
} from "@/db/__tests__/test-db";
import { assertAiRateLimit, checkAndConsumeAiRateLimit } from "../rate-limit";
import { AiRateLimitedError } from "../errors";

let dbAvailable = false;
let userA: string;
let userB: string;

beforeAll(async () => {
  const s = await tryConnect();
  dbAvailable = s !== null;
  if (!dbAvailable) return;
  await s?.end({ timeout: 1 });

  userA = await createTestAuthUser();
  userB = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;

  if (userA) {
    await db.delete(aiCoachRateLimits).where(eq(aiCoachRateLimits.userId, userA));
    await deleteTestAuthUser(userA);
  }
  if (userB) {
    await db.delete(aiCoachRateLimits).where(eq(aiCoachRateLimits.userId, userB));
    await deleteTestAuthUser(userB);
  }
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
});
