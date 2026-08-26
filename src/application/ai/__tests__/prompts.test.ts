import { describe, expect, it } from "vitest";
import { buildCoachSystemPrompt, KPSS_COACH_PROMPT_VERSION } from "../prompts";
import type { AiCoachContext } from "../types";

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
});
