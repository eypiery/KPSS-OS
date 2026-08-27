import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { aiCoachThreads, aiCoachUsage } from "@/db/schema/ai-coach";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  tryConnect,
} from "@/db/__tests__/test-db";
import {
  askAiCoach,
  createAiThread,
  deleteAiThread,
  getAiThreadMessages,
  listAiThreads,
} from "../ai-coach";
import * as serverAuth from "@/lib/supabase/server";

let dbAvailable = false;
let userA: string;

beforeAll(async () => {
  const s = await tryConnect();
  dbAvailable = s !== null;
  if (!dbAvailable) return;
  await s?.end({ timeout: 1 });

  userA = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;

  if (userA) {
    await db.delete(aiCoachThreads).where(eq(aiCoachThreads.userId, userA));
    await db.delete(aiCoachUsage).where(eq(aiCoachUsage.userId, userA));
    await deleteTestAuthUser(userA);
  }
});

function mockAuthUser(userId: string): serverAuth.AuthenticatedUser {
  return {
    id: userId,
    email: `${userId}@kpss-os.test`,
  };
}

describe("AI Coach Server Actions Integration Tests", () => {
  it("oturum olmadığında 'Oturum bulunamadı.' hatası döner", async () => {
    vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue(null);

    const res = await askAiCoach({ message: "Merhaba" });
    if (res.ok) {
      expect(res.ok).toBe(false);
      return;
    }
    expect(res.error).toBe("Oturum bulunamadı.");
  });

  it("geçersiz girdi verildiğinde doğrulama hatası döner", async () => {
    vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue(mockAuthUser(userA));

    const res = await askAiCoach({ message: "" });
    if (res.ok) {
      expect(res.ok).toBe(false);
      return;
    }
    expect(res.error).toContain("Mesaj boş olamaz");
  });

  it("başarılı akışta Server Action üzerinden thread oluşturulur ve mesajlaşılır", async () => {
    if (!dbAvailable) return;

    vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue(mockAuthUser(userA));

    const threadRes = await createAiThread("Eylem Planı");
    if (!threadRes.ok) {
      expect(threadRes.ok).toBe(true);
      return;
    }
    expect(threadRes.data.title).toBe("Eylem Planı");

    // Soru sor
    const askRes = await askAiCoach({
      threadId: threadRes.data.id,
      message: "Bugünkü çalışma planım nedir?",
    });

    if (!askRes.ok) {
      expect(askRes.ok).toBe(true);
      return;
    }
    expect(askRes.data.message.role).toBe("assistant");

    // Mesajları listele
    const listRes = await getAiThreadMessages(threadRes.data.id);
    if (!listRes.ok) {
      expect(listRes.ok).toBe(true);
      return;
    }
    expect(listRes.data.items).toHaveLength(2);

    // Thread listesi
    const threadsRes = await listAiThreads();
    if (!threadsRes.ok) {
      expect(threadsRes.ok).toBe(true);
      return;
    }
    expect(threadsRes.data.some((t) => t.id === threadRes.data.id)).toBe(true);

    // Thread sil
    const deleteRes = await deleteAiThread(threadRes.data.id);
    expect(deleteRes.ok).toBe(true);
  });
});
