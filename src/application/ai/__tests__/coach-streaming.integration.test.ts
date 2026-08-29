import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createTestAuthUser, deleteTestAuthUser, tryConnect } from "@/db/__tests__/test-db";
import { askAiCoachCore, createAiThreadCore } from "../coach";
import { AiProviderUnavailableError } from "../errors";
import { FakeAiProvider } from "@/lib/ai/fake-ai-provider";
import { FakeSafetyProvider, FakeVisionProvider } from "@/lib/ai/fake-capability-providers";
import type { AiProvider, AiProviderInput, AiProviderResponse } from "../types";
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

function extractStudentDataJson(systemPrompt: string): string {
  const match = systemPrompt.match(/<STUDENT_DATA>\n([\s\S]*?)\n<\/STUDENT_DATA>/);
  if (!match) throw new Error("Sistem isteminde <STUDENT_DATA> bloğu bulunamadı.");
  return match[1];
}

function messagesFor(threadId: string, role: "user" | "assistant") {
  return h.repo.messages.filter((m) => m.threadId === threadId && m.role === role);
}

class PartialStreamThenFailProvider implements AiProvider {
  readonly provider = "fake-partial";
  readonly model = "fake-partial-model";
  constructor(
    private readonly chunksBeforeFailure: string[],
    private readonly error: Error,
  ) {}

  async generateText(): Promise<AiProviderResponse> {
    throw this.error;
  }

  async generateTextStream(_input: AiProviderInput, onToken: (delta: string) => void): Promise<AiProviderResponse> {
    for (const chunk of this.chunksBeforeFailure) {
      onToken(chunk);
    }
    throw this.error;
  }
}

describe("askAiCoachCore — rota-bazlı bağlam profili (§2/§3)", () => {
  it("fast rota FAST_CONTEXT kullanır — DEEP_CONTEXT'e özgü alanlar sistem isteminde YOKTUR", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();
    const fastCoach = new FakeAiProvider({ defaultResponse: "Bugün Türkçe tekrarı yap." });
    const thread = await createAiThreadCore(userId, "Fast");

    await askAiCoachCore(userId, { threadId: thread.id, message: "Bugün ne çalışayım?" }, undefined, {
      providers: { fastCoach },
    });

    const studentData = extractStudentDataJson(fastCoach.calls[0].systemPrompt);
    expect(studentData).toContain("todayQuestions");
    expect(studentData).toContain("dueReviewsCount");
    expect(studentData).not.toContain("recentStudySummary");
    expect(studentData).not.toContain("subjectPerformance");
    expect(studentData).not.toContain("recentExams");
    expect(studentData).not.toContain("wrongAnswersBacklog");
    expect(studentData).not.toContain("spacedRepetitionBacklog");
  });

  it("deep rota DEEP_CONTEXT kullanır — tam bağlam alanları sistem isteminde VARDIR", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();
    const deepReasoning = new FakeAiProvider({ defaultResponse: "Detaylı analiz." });
    const thread = await createAiThreadCore(userId, "Deep");

    await askAiCoachCore(
      userId,
      { threadId: thread.id, message: "Matematik performansımı detaylı analiz eder misin?" },
      undefined,
      { providers: { deepReasoning } },
    );

    const prompt = deepReasoning.calls[0].systemPrompt;
    expect(prompt).toContain("recentStudySummary");
    expect(prompt).toContain("subjectPerformance");
    expect(prompt).toContain("spacedRepetitionBacklog");
  });

  it("vision rota da FAST_CONTEXT/VISION_CONTEXT profilini kullanır (DEEP alanları YOK)", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();
    const vision = new FakeVisionProvider({ defaultResponse: "Bu bir paragraf sorusu." });
    const thread = await createAiThreadCore(userId, "Vision");
    const tinyPngBase64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

    await askAiCoachCore(
      userId,
      { threadId: thread.id, message: "Bu soruyu çözer misin?", imageDataUrl: `data:image/png;base64,${tinyPngBase64}` },
      undefined,
      { visionProvider: vision },
    );

    const prompt = vision.calls[0].systemPrompt;
    expect(prompt).toContain("todayQuestions");
    expect(prompt).not.toContain("recentStudySummary");
    expect(prompt).not.toContain("subjectPerformance");
  });
});

describe("askAiCoachCore — akış (streaming) tüketimi (§7/§8/§12)", () => {
  it("fast rota: `onToken` her parçayla çağrılır, kalıcı asistan mesajı akıtılan içeriğin BİRLEŞİMİNE eşittir, TEK satır oluşur", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();
    const fastCoach = new FakeAiProvider({
      defaultResponse: "Bugün Türkçe tekrarı yap ve Matematik problem çöz.",
      streamChunks: ["Bugün ", "Türkçe ", "tekrarı ", "yap ", "ve ", "Matematik ", "problem ", "çöz."],
    });
    const thread = await createAiThreadCore(userId, "Fast akış");

    const streamedChunks: string[] = [];
    const result = await askAiCoachCore(
      userId,
      { threadId: thread.id, message: "Bugün ne çalışayım?" },
      undefined,
      { providers: { fastCoach } },
      { onToken: (delta) => streamedChunks.push(delta) },
    );

    expect(fastCoach.streamCalls).toHaveLength(1);
    const streamedFull = streamedChunks.join("");
    expect(streamedFull).toBe("Bugün Türkçe tekrarı yap ve Matematik problem çöz.");
    expect(result.message.content).toBe(streamedFull);

    const assistantRows = messagesFor(thread.id, "assistant");
    expect(assistantRows).toHaveLength(1);
    expect(assistantRows[0].content).toBe(streamedFull);
  });

  it("deep_with_critic rotasında: Ultra ADAYI ve eleştirmen çıktısı `onToken`e ASLA ulaşmaz — yalnızca NİHAİ sentez akar", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();
    const deepReasoning = new FakeAiProvider({ defaultResponse: "GİZLİ-ADAY-İÇERİK plan taslağı." });
    const critic = new FakeAiProvider({ defaultResponse: "GİZLİ-ELEŞTİRİ-İÇERİK sorun yok." });
    const fastCoach = new FakeAiProvider({ defaultResponse: "Nihai birleştirilmiş plan." });
    const safetyProvider = new FakeSafetyProvider();
    const thread = await createAiThreadCore(userId, "Critic akış");

    const streamedChunks: string[] = [];
    const result = await askAiCoachCore(
      userId,
      {
        threadId: thread.id,
        message: "Son üç denememi, yanlışlarımı ve tekrar kuyruğumu analiz edip gelecek haftayı planla.",
      },
      undefined,
      { providers: { deepReasoning, critic, fastCoach }, safetyProvider },
      { onToken: (delta) => streamedChunks.push(delta) },
    );

    expect(deepReasoning.streamCalls).toHaveLength(0);
    expect(critic.streamCalls).toHaveLength(0);

    const streamedFull = streamedChunks.join("");
    expect(streamedFull).toBe("Nihai birleştirilmiş plan.");
    expect(streamedFull).not.toContain("GİZLİ-ADAY-İÇERİK");
    expect(streamedFull).not.toContain("GİZLİ-ELEŞTİRİ-İÇERİK");
    expect(result.message.content).toBe(streamedFull);

    const assistantRows = messagesFor(thread.id, "assistant");
    expect(assistantRows).toHaveLength(1);
    expect(assistantRows[0].content).not.toContain("GİZLİ-ADAY-İÇERİK");
    expect(assistantRows[0].content).not.toContain("GİZLİ-ELEŞTİRİ-İÇERİK");
  });

  it("`reasoningContent` (varsa) `onToken`e ASLA sızmaz", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();
    const fastCoach = new FakeAiProvider({
      defaultResponse: "Görünen yanıt.",
      reasoningContent: "GİZLİ-MUHAKEME-İÇERİĞİ",
      streamChunks: ["Görünen ", "yanıt."],
    });
    const thread = await createAiThreadCore(userId, "Reasoning sızıntı testi");

    const streamedChunks: string[] = [];
    await askAiCoachCore(userId, { threadId: thread.id, message: "Bugün ne çalışayım?" }, undefined, { providers: { fastCoach } }, {
      onToken: (delta) => streamedChunks.push(delta),
    });

    expect(streamedChunks.join("")).not.toContain("GİZLİ-MUHAKEME");
  });

  it("fallback her zaman AKIŞSIZ çağrılır — birincil hiç parça üretmeden başarısız olursa fallback içeriği TEK parça halinde akışa yazılır", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();
    const deepReasoning = new FakeAiProvider({ simulatedError: new AiProviderUnavailableError() });
    const fastCoach = new FakeAiProvider({ defaultResponse: "Basit modda yanıt." });
    const thread = await createAiThreadCore(userId, "Fallback akış");

    const streamedChunks: string[] = [];
    const result = await askAiCoachCore(
      userId,
      { threadId: thread.id, message: "Matematik performansımı detaylı analiz eder misin?" },
      undefined,
      { providers: { deepReasoning, fastCoach } },
      { onToken: (delta) => streamedChunks.push(delta) },
    );

    expect(fastCoach.streamCalls).toHaveLength(0);
    expect(fastCoach.calls).toHaveLength(1);
    expect(streamedChunks).toHaveLength(1);
    expect(streamedChunks[0]).toBe(result.message.content);
    expect(result.message.content).toContain("Basit modda yanıt.");
    expect(result.message.content).toContain("Not:");
  });

  it("§8: birincil EN AZ BİR parça akıttıktan SONRA başarısız olursa fallback DENENMEZ, sahte asistan mesajı OLUŞMAZ, kullanıcı mesajı KORUNUR", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();
    const flaky = new PartialStreamThenFailProvider(["Yarım ", "kalan "], new AiProviderUnavailableError());
    const fallbackNeverCalled = new FakeAiProvider({ defaultResponse: "BU ASLA GÖRÜNMEMELİ" });
    const thread = await createAiThreadCore(userId, "Yarım akış hatası");

    const streamedChunks: string[] = [];
    await expect(
      askAiCoachCore(
        userId,
        { threadId: thread.id, message: "Matematik performansımı detaylı analiz eder misin?" },
        undefined,
        { providers: { deepReasoning: flaky, fastCoach: fallbackNeverCalled } },
        { onToken: (delta) => streamedChunks.push(delta) },
      ),
    ).rejects.toThrow();

    expect(streamedChunks).toEqual(["Yarım ", "kalan "]);
    expect(fallbackNeverCalled.calls).toHaveLength(0);

    const assistantRows = messagesFor(thread.id, "assistant");
    expect(assistantRows).toHaveLength(0);

    const userRows = messagesFor(thread.id, "user");
    expect(userRows).toHaveLength(1);
  });

  it("`onToken` verilmezse davranış tamamen akışsızdır (mevcut fallback yolu bozulmadı)", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();
    const fastCoach = new FakeAiProvider({ defaultResponse: "Akışsız yanıt.", streamChunks: ["parça1", "parça2"] });
    const thread = await createAiThreadCore(userId, "Akışsız");

    const result = await askAiCoachCore(userId, { threadId: thread.id, message: "Bugün ne çalışayım?" }, undefined, {
      providers: { fastCoach },
    });

    expect(fastCoach.streamCalls).toHaveLength(0);
    expect(fastCoach.calls).toHaveLength(1);
    expect(result.message.content).toBe("Akışsız yanıt.");
  });

  it("istemciden gelen fazladan alanlar rota veya bağlam profilini ETKİLEMEZ", async () => {
    if (!dbAvailable) return;
    const userId = await newTestUser();
    const fastCoach = new FakeAiProvider({ defaultResponse: "Sunucu kararı geçerli." });
    const deepReasoning = new FakeAiProvider({ defaultResponse: "kullanılmamalı" });
    const thread = await createAiThreadCore(userId, "Override denemesi (akış)");

    const maliciousInput = {
      threadId: thread.id,
      message: "Bugün ne çalışayım?",
      maxTokens: 999_999,
      stream: false,
      contextProfile: "deep",
    } as unknown as { threadId: string; message: string };

    const streamedChunks: string[] = [];
    const result = await askAiCoachCore(userId, maliciousInput, undefined, { providers: { fastCoach, deepReasoning } }, {
      onToken: (delta) => streamedChunks.push(delta),
    });

    expect(result.message.content).toBe("Sunucu kararı geçerli.");
    expect(deepReasoning.calls).toHaveLength(0);
    expect(fastCoach.calls[0].maxTokens).toBeUndefined();
  });
});
