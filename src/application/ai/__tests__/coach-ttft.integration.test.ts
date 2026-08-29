import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createTestAuthUser, deleteTestAuthUser, tryConnect } from "@/db/__tests__/test-db";
import { askAiCoachCore, createAiThreadCore } from "../coach";
import { AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT, AI_COACH_FAST_HISTORY_MESSAGE_LIMIT } from "../config";
import { FakeAiProvider } from "@/lib/ai/fake-ai-provider";
import { startAiTestHarness, type AiHarness } from "@/test/ai-integration-harness";

let dbAvailable = false;
let h: AiHarness;
const createdUserIds: string[] = [];

beforeAll(async () => {
  const sql = await tryConnect();
  dbAvailable = sql !== null;
  if (!dbAvailable) return;
  await sql?.end({ timeout: 1 });

  h = await startAiTestHarness();
});

afterEach(async () => {
  if (!dbAvailable) return;
  const userId = createdUserIds.pop();
  if (!userId) return;
  await deleteTestAuthUser(userId);
});

afterAll(async () => {
  if (h) await h.close();
  if (!dbAvailable) return;
  await Promise.all(
    createdUserIds.map(async (userId) => {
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
    expect(AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT).toBe(12);

    const userId = await newTestUser();
    const deepReasoning = new FakeAiProvider({ defaultResponse: "Detaylı analiz." });
    const thread = await createAiThreadCore(userId, "Deep geçmiş");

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
      providers: { fastCoach } },
    );

    const sentMessages = fastCoach.calls[0].messages;
    expect(sentMessages.map((m) => m.content)).toEqual(["İlk mesaj", "İlk yanıt", "İkinci mesaj"]);

    const systemPrompt = fastCoach.calls[0].systemPrompt;
    expect(systemPrompt).toContain("<STUDENT_DATA>");
    expect(systemPrompt).toContain("todayQuestions");

    const userRows = h.repo.messages.filter(
      (m) => m.threadId === thread.id && m.role === "user",
    );
    expect(userRows).toHaveLength(2);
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
    expect(systemPrompt).toContain("KURALLAR:");
    expect(systemPrompt).not.toContain("TEMEL KURALLAR VE GÜVENLİK SINIRLARI:");
  });
});
