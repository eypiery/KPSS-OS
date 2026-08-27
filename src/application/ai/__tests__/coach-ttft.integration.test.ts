import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { aiCoachMessages, aiCoachThreads, aiCoachUsage } from "@/db/schema/ai-coach";
import { createTestAuthUser, deleteTestAuthUser, tryConnect } from "@/db/__tests__/test-db";
import { askAiCoachCore, createAiThreadCore } from "../coach";
import { AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT, AI_COACH_FAST_HISTORY_MESSAGE_LIMIT } from "../config";
import { FakeAiProvider } from "@/lib/ai/fake-ai-provider";

/**
 * AI-COACH-TTFT-A §17 — TTFT fazının ASIL DAVRANIŞ DEĞİŞİKLİKLERİNİN (rota-
 * bazlı prompt seçimi, geçmiş penceresi 6→4, mesaj-kaydı/bağlam-inşası
 * paralelleştirmesi) SONUCU DOĞRU kaldığını uçtan uca (gerçek TEST DB, sahte
 * model sağlayıcıları) doğrular. Hiçbir gerçek NVIDIA çağrısı yapılmaz.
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

describe("askAiCoachCore — TTFT fazı davranış korunumu (§17)", () => {
  it("FAST geçmiş penceresi (4): doğal bir takip sorusunda EN SON alışveriş korunur, güncel mesaj ASLA düşmez", async () => {
    if (!dbAvailable) return;
    expect(AI_COACH_FAST_HISTORY_MESSAGE_LIMIT).toBe(4);

    const userId = await newTestUser();
    const fastCoach = new FakeAiProvider({ defaultResponse: "cevap" });
    const thread = await createAiThreadCore(userId, "Takip sorusu testi");

    // Doğal bir konuşma akışı kur: 3 önceki tur (6 mesaj) + şimdi bir takip sorusu.
    await askAiCoachCore(userId, { threadId: thread.id, message: "Bugün ne çalışayım?" }, undefined, {
      providers: { fastCoach: new FakeAiProvider({ defaultResponse: "Önce Matematik Problemler çöz, sonra Türkçe tekrarı yap." }) },
    });
    await askAiCoachCore(userId, { threadId: thread.id, message: "Kaç soru çözmeliyim?" }, undefined, {
      providers: { fastCoach: new FakeAiProvider({ defaultResponse: "En az 20 soru öneririm." }) },
    });
    await askAiCoachCore(userId, { threadId: thread.id, message: "Süre olarak ne kadar ayırmalıyım?" }, undefined, {
      providers: { fastCoach: new FakeAiProvider({ defaultResponse: "45 dakika yeterli olur." }) },
    });

    // Doğal takip sorusu — yalnızca EN SON asistan yanıtına ("45 dakika...") atıfta bulunuyor.
    await askAiCoachCore(
      userId,
      { threadId: thread.id, message: "Peki önce hangisinden başlayayım?" },
      undefined,
      { providers: { fastCoach } },
    );

    expect(fastCoach.calls).toHaveLength(1);
    const sentMessages = fastCoach.calls[0].messages;

    // Pencere sınırı UYGULANDI: en fazla `AI_COACH_FAST_HISTORY_MESSAGE_LIMIT` mesaj gönderildi.
    expect(sentMessages.length).toBeLessThanOrEqual(AI_COACH_FAST_HISTORY_MESSAGE_LIMIT);

    // Güncel kullanıcı mesajı HER ZAMAN pencerenin SON öğesidir — asla düşmez.
    expect(sentMessages[sentMessages.length - 1]).toEqual({
      role: "user",
      content: "Peki önce hangisinden başlayayım?",
    });

    // En son asistan yanıtı (takip sorusunun doğal olarak atıfta bulunduğu bağlam) pencerede YER ALIR.
    const contents = sentMessages.map((m) => m.content);
    expect(contents).toContain("45 dakika yeterli olur.");
  });

  it("deep geçmiş penceresi (12) FAST'ten ETKİLENMEDİ — ayrı sabitler bağımsız kalır", async () => {
    if (!dbAvailable) return;
    expect(AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT).toBe(12); // FAST 6→4 düşüşünden ETKİLENMEDİ

    const userId = await newTestUser();
    const deepReasoning = new FakeAiProvider({ defaultResponse: "Detaylı analiz." });
    const thread = await createAiThreadCore(userId, "Deep geçmiş");

    // AI_RATE_LIMIT_PER_MINUTE=5 olduğundan tek testte en fazla birkaç tur
    // birikimlenir (bkz. `coach-routing.integration.test.ts` aynı kısıt) —
    // burada 5 mesajın (2 tur + güncel) TAMAMININ 12 sınırına rahatça
    // sığdığını, deep rotanın kendi (fast'tan bağımsız) sınırını kullandığını
    // doğrulamak yeterlidir.
    await askAiCoachCore(userId, { threadId: thread.id, message: "Soru 1" }, undefined, {
      providers: { fastCoach: new FakeAiProvider({ defaultResponse: "Yanıt 1" }) },
    });
    await askAiCoachCore(userId, { threadId: thread.id, message: "Soru 2" }, undefined, {
      providers: { fastCoach: new FakeAiProvider({ defaultResponse: "Yanıt 2" }) },
    });

    await askAiCoachCore(
      userId,
      { threadId: thread.id, message: "Matematik performansımı detaylı analiz eder misin?" },
      undefined,
      { providers: { deepReasoning } },
    );

    expect(deepReasoning.calls).toHaveLength(1);
    // 2 önceki tur (4 mesaj) + güncel mesaj = 5 — FAST'in 4 sınırından FAZLA, hiçbiri KESİLMEDİ.
    expect(deepReasoning.calls[0].messages).toHaveLength(5);
  });

  it("mesaj-kaydı/bağlam-inşası paralelleştirmesi SONRASI doğru sonuç: doğru geçmiş + doğru rota-bazlı bağlam birlikte üretilir", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();
    const fastCoach = new FakeAiProvider({ defaultResponse: "cevap" });
    const thread = await createAiThreadCore(userId, "Paralellik doğruluğu");

    await askAiCoachCore(userId, { threadId: thread.id, message: "İlk mesaj" }, undefined, {
      providers: { fastCoach: new FakeAiProvider({ defaultResponse: "İlk yanıt" }) },
    });

    await askAiCoachCore(userId, { threadId: thread.id, message: "İkinci mesaj" }, undefined, {
      providers: { fastCoach },
    });

    const sentMessages = fastCoach.calls[0].messages;
    // Geçmiş DOĞRU sırada: önceki tur + şimdiki mesaj (paralel bağlam inşası
    // geçmiş sorgusunun DOĞRU, mesaj-kaydından SONRAKİ sonucu görmesini etkilemedi).
    expect(sentMessages.map((m) => m.content)).toEqual(["İlk mesaj", "İlk yanıt", "İkinci mesaj"]);

    // Sistem istemi rota-bazlı DOĞRU (kompakt FAST) profili kullandı.
    const systemPrompt = fastCoach.calls[0].systemPrompt;
    expect(systemPrompt).toContain("<STUDENT_DATA>");
    expect(systemPrompt).toContain("todayQuestions");

    const userRows = await db
      .select()
      .from(aiCoachMessages)
      .where(and(eq(aiCoachMessages.threadId, thread.id), eq(aiCoachMessages.role, "user")));
    expect(userRows).toHaveLength(2); // her iki kullanıcı mesajı da TAM OLARAK bir kez kaydedildi
  });

  it("istemciden gelen fazladan alanlar prompt/bağlam profilini ETKİLEMEZ (kompakt FAST istemi yine seçilir)", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();
    const fastCoach = new FakeAiProvider({ defaultResponse: "Sunucu kararı geçerli." });
    const thread = await createAiThreadCore(userId, "Override denemesi");

    const maliciousInput = {
      threadId: thread.id,
      message: "Bugün ne çalışayım?",
      promptProfile: "deep",
      historyLimit: 999,
    } as unknown as { threadId: string; message: string };

    await askAiCoachCore(userId, maliciousInput, undefined, { providers: { fastCoach } });

    const systemPrompt = fastCoach.calls[0].systemPrompt;
    // Kompakt FAST istemi işaretleri (tam istemde OLMAYAN kısa "KURALLAR:" başlığı) mevcut.
    expect(systemPrompt).toContain("KURALLAR:");
    expect(systemPrompt).not.toContain("TEMEL KURALLAR VE GÜVENLİK SINIRLARI:"); // yalnızca TAM istemde var
  });
});
