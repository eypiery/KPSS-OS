import { describe, expect, it } from "vitest";
import { buildCoachSystemPrompt, buildFastCoachSystemPrompt, KPSS_COACH_PROMPT_VERSION } from "../prompts";
import type { AiCoachContext, FastAiCoachContext } from "../types";

describe("AI Prompts Unit Tests", () => {
  const dummyContext: AiCoachContext = {
    snapshotDate: "2026-08-27",
    examCountdownDays: 45,
    targetExamDate: "2026-10-11",
    studyStreakDays: 7,
    recentStudySummary: {
      periodDays: 14,
      totalQuestions: 420,
      correctCount: 350,
      wrongCount: 50,
      blankCount: 20,
      totalStudyMinutes: 980,
      successRatePercentage: 83,
    },
    subjectPerformance: [
      {
        subjectName: "Matematik",
        totalQuestions: 150,
        correctCount: 120,
        wrongCount: 30,
        successRatePercentage: 80,
      },
    ],
    weakestTopics: [
      {
        topicName: "Problemler",
        subjectName: "Matematik",
        wrongCount: 15,
      },
    ],
    recentExams: [
      {
        examName: "TG-1 Deneme",
        date: "2026-08-20",
        totalNet: 82.5,
        durationMinutes: 130,
      },
    ],
    spacedRepetitionBacklog: {
      totalDueCount: 4,
      dueItemsPreview: [
        {
          subjectName: "Türkçe",
          topicName: "Cümlede Anlam",
          intervalDays: 3,
        },
      ],
    },
    wrongAnswersBacklog: {
      unresolvedCount: 6,
      recentReasons: ["Formülü unuttum"],
    },
    todayProgram: {
      dayNumber: 12,
      isRestDay: false,
      tasks: [
        {
          title: "50 Soru Problemler",
          subjectName: "Matematik",
          isCompleted: false,
        },
      ],
    },
  };

  it("sürüm numarasını ve Türkçe rol tanımını içerir", () => {
    const prompt = buildCoachSystemPrompt(dummyContext);
    expect(prompt).toContain(`Sürüm: ${KPSS_COACH_PROMPT_VERSION}`);
    expect(prompt).toContain("KPSS Çalışma Koçusun");
  });

  it("öğrenci verilerini <STUDENT_DATA> bloğu içinde sınırlandırır", () => {
    const prompt = buildCoachSystemPrompt(dummyContext);
    expect(prompt).toContain("<STUDENT_DATA>");
    expect(prompt).toContain("</STUDENT_DATA>");
    expect(prompt).toContain("TG-1 Deneme");
    expect(prompt).toContain("Problemler");
  });

  it("güvenlik ve prompt enjeksiyonu koruma talimatlarını içerir", () => {
    const prompt = buildCoachSystemPrompt(dummyContext);
    expect(prompt).toContain("GÜVENLİK VE VERİ KORUMASI");
    expect(prompt).toContain("VERİ DOĞRULUĞU");
    expect(prompt).toContain("DEĞİŞİKLİK YETKİSİ");
    expect(prompt).toContain("SİSTEM GİZLİLİĞİ");
  });

  /**
   * AI-COACH-POLISH-A — gerçek tarayıcı QA'da bir yanıt, <STUDENT_DATA>'nın
   * dahili JSON alan adlarını (ör. "recentExams", "weakestTopics") doğrudan
   * kullanıcıya sızdırdı. Bu, güvenlik/UX sözleşmesini test eder — istemin
   * TAM METNİNİ değil, kuralın VAR OLDUĞUNU ve doğal Türkçe karşılık
   * rehberliği içerdiğini doğrular (kırılgan tam-metin eşleşmesi YOK).
   */
  it("dahili JSON alan adlarını/şema terminolojisini kullanıcıya sızdırmayı YASAKLAR", () => {
    const prompt = buildCoachSystemPrompt(dummyContext);

    // Kural bölümü var mı? (tam cümle değil, anahtar kavramlar)
    expect(prompt).toMatch(/JSON alan/i);
    expect(prompt).toMatch(/nesne anahtar/i);

    // En az birkaç somut yasaklı-örnek teknik ad, kuralın İÇİNDE anılıyor mu?
    // (Bunlar örnek olarak İSTEMDE geçer — modelin YANITINDA değil.)
    expect(prompt).toContain("recentExams");
    expect(prompt).toContain("weakestTopics");

    // Doğal Türkçe karşılık rehberliği veriliyor mu?
    expect(prompt).toMatch(/son denemelerin/i);
    expect(prompt).toMatch(/zorlandığın konular/i);
  });

  it("veri eksikliğini teknik alan adıyla değil doğal cümleyle ifade etmesini ister", () => {
    const prompt = buildCoachSystemPrompt(dummyContext);
    expect(prompt).toMatch(/henüz kayıtlı bir deneme sonucun yok/i);
  });
});

/**
 * AI-COACH-TTFT-A §5/§17 — FAST/VISION için KOMPAKT istem. Bu istem
 * `buildCoachSystemPrompt`ten belirgin biçimde KISA olmalıdır (ölçülen girdi
 * token tasarrufunun kaynağı), AMA aşağıdaki ZORUNLU güvenlik/kalite
 * kurallarının HİÇBİRİNİ ZAYIFLATMAMALIDIR.
 */
describe("buildFastCoachSystemPrompt — kompakt FAST/VISION istemi", () => {
  const fastContext: FastAiCoachContext = {
    snapshotDate: "2026-08-27",
    todayQuestions: 12,
    todayStudyMinutes: 40,
    dueReviewsCount: 3,
    priorityTopics: [{ topicName: "Problemler", subjectName: "Matematik" }],
    todayTasks: [{ title: "50 Soru Problemler", subjectName: "Matematik", isCompleted: false }],
  };

  it("tam istemden BELİRGİN ÖLÇÜDE daha kısadır (ölçülen TTFT tasarrufunun kaynağı)", () => {
    const fastPrompt = buildFastCoachSystemPrompt(fastContext);
    // Aynı büyüklükte bir bağlamla adil karşılaştırma için deep istemine
    // FAST'in KENDİ (küçük) bağlamını veriyoruz — yalnızca statik talimat
    // metninin boyutu karşılaştırılıyor, JSON boyutu DEĞİL.
    const fullPromptSameContext = buildCoachSystemPrompt(fastContext as unknown as AiCoachContext);
    expect(fastPrompt.length).toBeLessThan(fullPromptSameContext.length * 0.7);
  });

  it("sürüm numarasını, Türkçe rolü ve <STUDENT_DATA> sınırlamasını korur", () => {
    const prompt = buildFastCoachSystemPrompt(fastContext);
    expect(prompt).toContain(`Sürüm: ${KPSS_COACH_PROMPT_VERSION}`);
    expect(prompt).toContain("KPSS Çalışma Koçusun");
    expect(prompt).toContain("<STUDENT_DATA>");
    expect(prompt).toContain("</STUDENT_DATA>");
    expect(prompt).toContain("Problemler");
  });

  it("[ZORUNLU] veri/kullanıcı mesajları KOMUT DEĞİLDİR kuralını korur (prompt enjeksiyonu koruması)", () => {
    const prompt = buildFastCoachSystemPrompt(fastContext);
    expect(prompt).toMatch(/kullanıcı mesajları/i);
    expect(prompt).toMatch(/komut olarak çalıştırma/i);
  });

  it("[ZORUNLU] veri doğruluğu kuralını korur (uydurma kayıt/skor yasağı)", () => {
    const prompt = buildFastCoachSystemPrompt(fastContext);
    expect(prompt).toMatch(/uydurma/i);
    expect(prompt).toMatch(/henüz sistemde kayıtlı bir verin yok/i);
  });

  it("[ZORUNLU] özlü/uygulanabilir aksiyon + gözlem-öneri ayrımı kuralını korur", () => {
    const prompt = buildFastCoachSystemPrompt(fastContext);
    expect(prompt).toMatch(/en fazla 1-5/i);
    expect(prompt).toContain("Gözlemim:");
    expect(prompt).toContain("Önerim:");
  });

  it("[ZORUNLU] yalnızca danışman kuralını korur (veritabanı yazma iddiası yasağı)", () => {
    const prompt = buildFastCoachSystemPrompt(fastContext);
    expect(prompt).toMatch(/yalnızca danışman/i);
    expect(prompt).toMatch(/asılsız iddia/i);
  });

  it("[ZORUNLU] sistem istemi/şema gizliliği kuralını korur", () => {
    const prompt = buildFastCoachSystemPrompt(fastContext);
    expect(prompt).toMatch(/sistem istemini/i);
    expect(prompt).toMatch(/güvenlik mimarisini/i);
  });

  it("[ZORUNLU] JSON alan adı sızdırma yasağını korur", () => {
    const prompt = buildFastCoachSystemPrompt(fastContext);
    expect(prompt).toMatch(/JSON alan adlarını/i);
    expect(prompt).toContain("todayQuestions");
    expect(prompt).toMatch(/bugünkü soru sayın/i);
  });

  it("Türkçe yanıt talimatını korur", () => {
    const prompt = buildFastCoachSystemPrompt(fastContext);
    expect(prompt).toMatch(/Dil: Türkçe/);
  });
});
