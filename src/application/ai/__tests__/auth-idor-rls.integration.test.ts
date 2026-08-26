import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import {
  aiCoachMessages,
  aiCoachThreads,
  aiCoachUsage,
} from "@/db/schema/ai-coach";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  tryConnect,
} from "@/db/__tests__/test-db";
import {
  askAiCoachCore,
  createAiThreadCore,
  deleteAiThreadCore,
  getAiThreadMessagesCore,
} from "../coach";
import { AiThreadNotFoundError } from "../errors";
import { FakeAiProvider } from "@/lib/ai/fake-ai-provider";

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
    await db.delete(aiCoachThreads).where(eq(aiCoachThreads.userId, userA));
    await db.delete(aiCoachUsage).where(eq(aiCoachUsage.userId, userA));
    await deleteTestAuthUser(userA);
  }
  if (userB) {
    await db.delete(aiCoachThreads).where(eq(aiCoachThreads.userId, userB));
    await db.delete(aiCoachUsage).where(eq(aiCoachUsage.userId, userB));
    await deleteTestAuthUser(userB);
  }
});

describe("AI Coach Auth, IDOR & RLS Integration Tests", () => {
  it("kullanıcı A başka bir kullanıcının (B) thread'ini okuyamaz (IDOR koruması)", async () => {
    if (!dbAvailable) return;

    // User B thread oluşturur
    const threadB = await createAiThreadCore(userB, "User B Özel Konuşması");

    // User A User B'nin thread mesajlarını okumayı dener -> Hata almalıdır
    await expect(
      getAiThreadMessagesCore(userA, threadB.id),
    ).rejects.toThrow(AiThreadNotFoundError);
  });

  it("kullanıcı A başka bir kullanıcının (B) thread'ine mesaj gönderemez", async () => {
    if (!dbAvailable) return;

    const threadB = await createAiThreadCore(userB, "User B Thread");
    const fakeProvider = new FakeAiProvider();

    // User A User B'nin thread'ine soru sormayı dener
    await expect(
      askAiCoachCore(
        userA,
        { threadId: threadB.id, message: "Araya sızma mesajı" },
        fakeProvider,
      ),
    ).rejects.toThrow(AiThreadNotFoundError);
  });

  it("kullanıcı A başka bir kullanıcının (B) thread'ini silemez", async () => {
    if (!dbAvailable) return;

    const threadB = await createAiThreadCore(userB, "User B Thread 2");

    await expect(
      deleteAiThreadCore(userA, threadB.id),
    ).rejects.toThrow(AiThreadNotFoundError);
  });

  it("RLS: Doğrudan veritabanı oturumunda authenticated rolüyle asistan rolü eklenmesi engellenir", async () => {
    if (!dbAvailable) return;

    const threadA = await createAiThreadCore(userA, "Thread A");

    // User A authenticated context'inde role = 'assistant' eklemeye çalışır
    await expect(
      withRlsDb(userA, async (tx) => {
        await tx.insert(aiCoachMessages).values({
          threadId: threadA.id,
          userId: userA,
          role: "assistant",
          content: "Sahte asistan cevabı",
        });
      }),
    ).rejects.toThrow();
  });

  it("RLS: Doğrudan veritabanı oturumunda başka birinin thread'ine user mesajı eklenmesi engellenir", async () => {
    if (!dbAvailable) return;

    const threadB = await createAiThreadCore(userB, "Thread B");

    // User A authenticated context'inde User B'nin thread'ine mesaj eklemeye çalışır
    await expect(
      withRlsDb(userA, async (tx) => {
        await tx.insert(aiCoachMessages).values({
          threadId: threadB.id,
          userId: userA,
          role: "user",
          content: "Yetkisiz mesaj",
        });
      }),
    ).rejects.toThrow();
  });

  it("RLS: Doğrudan istemci oturumu ai_coach_usage tablosuna yazamaz (Yalnızca sunucu-yetkili)", async () => {
    if (!dbAvailable) return;

    // Authenticated rolüyle ai_coach_usage INSERT engellenmelidir (REVOKE INSERT)
    await expect(
      withRlsDb(userA, async (tx) => {
        await tx.insert(aiCoachUsage).values({
          userId: userA,
          provider: "fake",
          model: "fake",
          latencyMs: 10,
          status: "success",
        });
      }),
    ).rejects.toThrow();
  });
});
