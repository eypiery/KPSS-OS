import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { aiCoachMessages, aiCoachThreads, aiCoachUsage } from "@/db/schema/ai-coach";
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
  listAiThreadsCore,
} from "../coach";
import {
  AiInvalidMessageError,
  AiProviderTimeoutError,
  AiThreadNotFoundError,
} from "../errors";
import { FakeAiProvider } from "@/lib/ai/fake-ai-provider";

let dbAvailable = false;
let userA: string;
let userB: string;

beforeAll(async () => {
  const sql = await tryConnect();
  dbAvailable = sql !== null;
  if (!dbAvailable) return;
  await sql?.end({ timeout: 1 });

  userA = await createTestAuthUser();
  userB = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;

  // Temizlik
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

describe("AI Coach Application Integration Tests", () => {
  it("kullanıcı yeni bir konuşma dizisi (thread) oluşturabilir ve listeleyebilir", async () => {
    if (!dbAvailable) return;

    const thread = await createAiThreadCore(userA, "Matematik Koçluğu");
    expect(thread.id).toBeDefined();
    expect(thread.title).toBe("Matematik Koçluğu");
    expect(thread.userId).toBe(userA);

    const threads = await listAiThreadsCore(userA);
    expect(threads.some((t) => t.id === thread.id)).toBe(true);

    // B kullanıcısı A'nın thread'ini listesinde göremez
    const threadsB = await listAiThreadsCore(userB);
    expect(threadsB.some((t) => t.id === thread.id)).toBe(false);
  });

  it("boş veya aşırı uzun mesajlar AiInvalidMessageError ile reddedilir", async () => {
    if (!dbAvailable) return;

    // Boş mesaj
    await expect(
      askAiCoachCore(userA, { message: "   " }),
    ).rejects.toThrow(AiInvalidMessageError);

    // 1000 karakterden uzun mesaj
    const hugeMessage = "A".repeat(1001);
    await expect(
      askAiCoachCore(userA, { message: hugeMessage }),
    ).rejects.toThrow(AiInvalidMessageError);
  });

  it("başarılı AI koç yanıtında kullanıcı mesajı, asistan yanıtı ve kullanım günlüğü kaydedilir", async () => {
    if (!dbAvailable) return;

    const fakeProvider = new FakeAiProvider({
      defaultResponse: "Problemler konusuna ağırlık vermelisin.",
      simulatedTokens: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
    });

    const thread = await createAiThreadCore(userA, "Test Thread");
    const result = await askAiCoachCore(
      userA,
      { threadId: thread.id, message: "Bugün hangi derse çalışayım?" },
      fakeProvider,
    );

    expect(result.threadId).toBe(thread.id);
    expect(result.message.role).toBe("assistant");
    expect(result.message.content).toBe("Problemler konusuna ağırlık vermelisin.");
    expect(result.usage?.totalTokens).toBe(150);

    // Mesaj geçmişini doğrula
    const messages = await getAiThreadMessagesCore(userA, thread.id);
    expect(messages.items).toHaveLength(2);
    expect(messages.items[0].role).toBe("user");
    expect(messages.items[0].content).toBe("Bugün hangi derse çalışayım?");
    expect(messages.items[1].role).toBe("assistant");
    expect(messages.items[1].content).toBe("Problemler konusuna ağırlık vermelisin.");

    // Kullanım günlüğünü doğrula
    const usageRows = await db
      .select()
      .from(aiCoachUsage)
      .where(and(eq(aiCoachUsage.userId, userA), eq(aiCoachUsage.threadId, thread.id)));

    expect(usageRows).toHaveLength(1);
    expect(usageRows[0].status).toBe("success");
    expect(usageRows[0].totalTokens).toBe(150);
    expect(usageRows[0].provider).toBe("fake");
  });

  it("sağlayıcı hatasında kullanıcı mesajı korunur, sahte asistan mesajı üretilmez", async () => {
    if (!dbAvailable) return;

    const failingProvider = new FakeAiProvider({
      simulatedError: new AiProviderTimeoutError("Zaman aşımı simülasyonu"),
    });
    // AI-COACH-MULTI-MODEL-A: fastCoach başarısız olduğunda router TEK bir
    // sınırlı fallback denemesi yapar (bkz. `coach.ts` `generateWithFallback`).
    // Bu testin "sahte asistan mesajı ASLA üretilmez" değişmezini gerçekten
    // sınaması için fallback rolü de başarısız olmalıdır — aksi halde fallback
    // sessizce başarılı bir yanıt üretir ve test hiçbir şey kanıtlamaz.
    const failingFallbackProvider = new FakeAiProvider({
      simulatedError: new AiProviderTimeoutError("Zaman aşımı simülasyonu (fallback)"),
    });

    const thread = await createAiThreadCore(userA, "Hata Test Thread");

    await expect(
      askAiCoachCore(
        userA,
        { threadId: thread.id, message: "Cevap verilemeyecek soru" },
        failingProvider,
        { providers: { deepReasoning: failingFallbackProvider } },
      ),
    ).rejects.toThrow(AiProviderTimeoutError);

    // Mesaj geçmişinde yalnızca kullanıcı mesajı olmalı, asistan mesajı OLMAMALI
    const messages = await getAiThreadMessagesCore(userA, thread.id);
    expect(messages.items).toHaveLength(1);
    expect(messages.items[0].role).toBe("user");
    expect(messages.items[0].content).toBe("Cevap verilemeyecek soru");

    // Kullanım günlüğünde hata kaydedilmiş olmalı
    const usageRows = await db
      .select()
      .from(aiCoachUsage)
      .where(and(eq(aiCoachUsage.userId, userA), eq(aiCoachUsage.threadId, thread.id)));

    expect(usageRows.some((u) => u.status === "timeout")).toBe(true);
  });

  it("konuşma geçmişi sağlayıcıya sınırlandırılmış olarak iletilir", async () => {
    if (!dbAvailable) return;

    const fakeProvider = new FakeAiProvider();
    const thread = await createAiThreadCore(userA, "Tarihçe Sınır Testi");

    // 12 adet mesaj ekleyelim
    for (let i = 1; i <= 6; i++) {
      await db.insert(aiCoachMessages).values([
        {
          threadId: thread.id,
          userId: userA,
          role: "user",
          content: `Kullanıcı Mesajı ${i}`,
        },
        {
          threadId: thread.id,
          userId: userA,
          role: "assistant",
          content: `Asistan Mesajı ${i}`,
        },
      ]);
    }

    await askAiCoachCore(
      userA,
      { threadId: thread.id, message: "Son soru" },
      fakeProvider,
    );

    expect(fakeProvider.calls).toHaveLength(1);
    // AI_COACH_HISTORY_MESSAGE_LIMIT = 10 olduğundan en fazla 10 mesaj gitmelidir
    expect(fakeProvider.calls[0].messages.length).toBeLessThanOrEqual(10);
  });

  it("konuşma silindiğinde mesajları ile birlikte temizlenir", async () => {
    if (!dbAvailable) return;

    const thread = await createAiThreadCore(userA, "Silinecek Thread");
    await db.insert(aiCoachMessages).values({
      threadId: thread.id,
      userId: userA,
      role: "user",
      content: "Silinecek mesaj",
    });

    await deleteAiThreadCore(userA, thread.id);

    // Thread artık bulunamaz
    await expect(getAiThreadMessagesCore(userA, thread.id)).rejects.toThrow(
      AiThreadNotFoundError,
    );
  });
});
