import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { aiCoachThreads, aiCoachUsage } from "@/db/schema/ai-coach";
import { createTestAuthUser, deleteTestAuthUser, tryConnect } from "@/db/__tests__/test-db";
import { askAiCoachCore, createAiThreadCore } from "../coach";
import { AiProviderUnavailableError } from "../errors";
import { FakeAiProvider } from "@/lib/ai/fake-ai-provider";
import { FakeSafetyProvider, FakeVisionProvider } from "@/lib/ai/fake-capability-providers";

/**
 * AI-COACH-MULTI-MODEL-A — router + critic pipeline + rol-bazlı kullanım
 * kaydının uçtan uca (gerçek TEST DB, sahte model sağlayıcıları) testleri.
 * Hiçbir gerçek NVIDIA çağrısı yapılmaz.
 *
 * Her test KENDİ kullanıcısını oluşturur — AI_RATE_LIMIT_PER_MINUTE=5 paylaşılan
 * tek bir kullanıcıyla bu dosyadaki 6 testi aynı dakikada tüketirdi.
 */
let dbAvailable = false;
const createdUserIds: string[] = [];

beforeAll(async () => {
  const sql = await tryConnect();
  dbAvailable = sql !== null;
  if (!dbAvailable) return;
  await sql?.end({ timeout: 1 });
});

afterEach(async () => {
  if (!dbAvailable) return;
  const userId = createdUserIds.pop();
  if (!userId) return;
  await db.delete(aiCoachThreads).where(eq(aiCoachThreads.userId, userId));
  await db.delete(aiCoachUsage).where(eq(aiCoachUsage.userId, userId));
  await deleteTestAuthUser(userId);
});

afterAll(async () => {
  if (!dbAvailable) return;
  await Promise.all(
    createdUserIds.map(async (userId) => {
      await db.delete(aiCoachThreads).where(eq(aiCoachThreads.userId, userId));
      await db.delete(aiCoachUsage).where(eq(aiCoachUsage.userId, userId));
      await deleteTestAuthUser(userId).catch(() => {});
    }),
  );
});

async function newTestUser(): Promise<string> {
  const userId = await createTestAuthUser();
  createdUserIds.push(userId);
  return userId;
}

async function usageRowsFor(userId: string, threadId: string) {
  return db
    .select()
    .from(aiCoachUsage)
    .where(and(eq(aiCoachUsage.userId, userId), eq(aiCoachUsage.threadId, threadId)));
}

describe("askAiCoachCore — çoklu-model yönlendirme", () => {
  it("(1) rutin bir soru YALNIZCA fastCoach'u çağırır (tek dış çağrı, tek kullanım satırı)", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();

    const fastCoach = new FakeAiProvider({ defaultResponse: "Bugün Türkçe tekrarı yap.", modelName: "fake-lightning" });
    const thread = await createAiThreadCore(userId, "Rutin");

    const result = await askAiCoachCore(
      userId,
      { threadId: thread.id, message: "Bugün ne çalışayım?" },
      undefined,
      { providers: { fastCoach } },
    );

    expect(result.message.content).toBe("Bugün Türkçe tekrarı yap.");
    expect(fastCoach.calls).toHaveLength(1);

    const rows = await usageRowsFor(userId, thread.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].model).toBe("fake-lightning");
    expect(rows[0].status).toBe("success");
  });

  it("(2/13) yüksek etkili planlama isteği Ultra+DeepSeek+sentez hattını çalıştırır ve HER ÇAĞRI için ayrı kullanım satırı kaydeder", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();

    const deepReasoning = new FakeAiProvider({ defaultResponse: "Aday plan.", modelName: "fake-ultra" });
    const critic = new FakeAiProvider({ defaultResponse: "Belirgin bir sorun yok.", modelName: "fake-deepseek" });
    const fastCoach = new FakeAiProvider({ defaultResponse: "Nihai birleştirilmiş plan.", modelName: "fake-lightning" });
    const safetyProvider = new FakeSafetyProvider();
    const thread = await createAiThreadCore(userId, "Planlama");

    const result = await askAiCoachCore(
      userId,
      {
        threadId: thread.id,
        message: "Son üç denememi, yanlışlarımı ve tekrar kuyruğumu analiz edip gelecek haftayı planla.",
      },
      undefined,
      { providers: { deepReasoning, critic, fastCoach }, safetyProvider },
    );

    expect(result.message.content).toBe("Nihai birleştirilmiş plan.");
    expect(deepReasoning.calls).toHaveLength(1);
    expect(critic.calls).toHaveLength(1);
    expect(fastCoach.calls).toHaveLength(1); // yalnızca sentez adımı — ayrı bir "fast" ilk çağrı YOK
    expect(safetyProvider.calls).toHaveLength(1); // yalnızca bu yüksek-etkili yolun NİHAİ çıktısında

    const rows = await usageRowsFor(userId, thread.id);
    const models = rows.map((r) => r.model).sort();
    expect(models).toEqual(["fake-content-safety", "fake-deepseek", "fake-lightning", "fake-ultra"].sort());
  });

  it("(3/4) basit bir soru DeepSeek'i HİÇBİR ZAMAN çağırmaz", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();

    const fastCoach = new FakeAiProvider({ defaultResponse: "Kısa yanıt." });
    const critic = new FakeAiProvider({ defaultResponse: "kullanılmamalı" });
    const thread = await createAiThreadCore(userId, "Basit soru");

    await askAiCoachCore(
      userId,
      { threadId: thread.id, message: "Türev nedir?" },
      undefined,
      { providers: { fastCoach, critic } },
    );

    expect(critic.calls).toHaveLength(0);
  });

  it("(6) fotoğraf eki varsa YALNIZCA vision sağlayıcısı çağrılır", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();

    const vision = new FakeVisionProvider({ defaultResponse: "Bu bir paragraf sorusu." });
    const fastCoach = new FakeAiProvider({ defaultResponse: "kullanılmamalı" });
    const thread = await createAiThreadCore(userId, "Fotoğraf");

    // 1x1 şeffaf PNG — gerçek imza baytlarıyla eşleşen minimal geçerli görsel.
    const tinyPngBase64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

    const result = await askAiCoachCore(
      userId,
      { threadId: thread.id, message: "Bu soruyu çözer misin?", imageDataUrl: `data:image/png;base64,${tinyPngBase64}` },
      undefined,
      { providers: { fastCoach }, visionProvider: vision },
    );

    expect(result.message.content).toBe("Bu bir paragraf sorusu.");
    expect(vision.calls).toHaveLength(1);
    expect(fastCoach.calls).toHaveLength(0);

    const rows = await usageRowsFor(userId, thread.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].model).toBe("fake-muse-glimmer-30b");
  });

  it("(5) istemci girdisindeki fazladan `model`/`provider` alanları rota seçimini ETKİLEMEZ", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();

    const fastCoach = new FakeAiProvider({ defaultResponse: "Sunucu kararı geçerli." });
    const deepReasoning = new FakeAiProvider({ defaultResponse: "kullanılmamalı" });
    const thread = await createAiThreadCore(userId, "Override denemesi");

    const maliciousInput = {
      threadId: thread.id,
      message: "Bugün ne çalışayım?",
      model: "deepseek-ai/deepseek-v4-flash-0731",
      provider: "attacker-controlled",
      route: "deep_with_critic",
    } as unknown as { threadId: string; message: string };

    const result = await askAiCoachCore(userId, maliciousInput, undefined, {
      providers: { fastCoach, deepReasoning },
    });

    expect(result.message.content).toBe("Sunucu kararı geçerli.");
    expect(deepReasoning.calls).toHaveLength(0);
  });

  it("(11/12) birincil model kullanılamıyorsa TEK bir sınırlı fallback denemesi yapılır ve durum açıkça belirtilir", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();

    const deepReasoning = new FakeAiProvider({ simulatedError: new AiProviderUnavailableError() });
    const fastCoach = new FakeAiProvider({ defaultResponse: "Basit modda yanıt." });
    const thread = await createAiThreadCore(userId, "Fallback");

    const result = await askAiCoachCore(
      userId,
      { threadId: thread.id, message: "Matematik performansımı detaylı analiz eder misin?" },
      undefined,
      { providers: { deepReasoning, fastCoach } },
    );

    expect(deepReasoning.calls).toHaveLength(1);
    expect(fastCoach.calls).toHaveLength(1); // TEK fallback denemesi — tekrar YOK
    expect(result.message.content).toContain("Basit modda yanıt.");
    expect(result.message.content).toContain("Not:");

    const rows = await usageRowsFor(userId, thread.id);
    expect(rows).toHaveLength(2);
    expect(rows.some((r) => r.status === "provider_error")).toBe(true);
    expect(rows.some((r) => r.status === "success")).toBe(true);
  });
});
