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
  dbAvailable = sqlAvailable(s);
  if (!dbAvailable) return;
  await s?.end({ timeout: 1 });

  userA = await createTestAuthUser();
});

function sqlAvailable(s: any): boolean {
  return s !== null;
}

afterAll(async () => {
  if (!dbAvailable) return;

  if (userA) {
    await db.delete(aiCoachThreads).where(eq(aiCoachThreads.userId, userA));
    await db.delete(aiCoachUsage).where(eq(aiCoachUsage.userId, userA));
    await deleteTestAuthUser(userA);
  }
});

describe("AI Coach Server Actions Integration Tests", () => {
  it("oturum olmadığında 'Oturum bulunamadı.' hatası döner", async () => {
    vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue(null);

    const res = await askAiCoach({ message: "Merhaba" });
    expect(res.ok).toBe(false);
    expect(res.error).toBe("Oturum bulunamadı.");
  });

  it("geçersiz girdi verildiğinde doğrulama hatası döner", async () => {
    vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue({
      id: userA,
    } as any);

    const res = await askAiCoach({ message: "" });
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Mesaj boş olamaz");
  });

  it("başarılı akışta Server Action üzerinden thread oluşturulur ve mesajlaşılır", async () => {
    if (!dbAvailable) return;

    vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue({
      id: userA,
    } as any);

    const threadRes = await createAiThread("Eylem Planı");
    expect(threadRes.ok).toBe(true);
    if (!threadRes.ok) return;

    expect(threadRes.data.title).toBe("Eylem Planı");

    // Soru sor
    const askRes = await askAiCoach({
      threadId: threadRes.data.id,
      message: "Bugünkü çalışma planım nedir?",
    });

    expect(askRes.ok).toBe(true);
    if (!askRes.ok) return;
    expect(askRes.data.message.role).toBe("assistant");

    // Mesajları listele
    const listRes = await getAiThreadMessages(threadRes.data.id);
    expect(listRes.ok).toBe(true);
    if (!listRes.ok) return;
    expect(listRes.data.items).toHaveLength(2);

    // Thread sil
    const deleteRes = await deleteAiThread(threadRes.data.id);
    expect(deleteRes.ok).toBe(true);
  });
});
