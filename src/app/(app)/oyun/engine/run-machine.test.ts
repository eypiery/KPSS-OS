import { describe, expect, it } from "vitest";
import {
  createInitialState,
  currentItem,
  isRunActive,
  lastAnswer,
  runReducer,
  runSummary,
  type RunEvent,
  type RunState,
} from "./run-machine";
import type { GameItem } from "./types";

function item(index: number, correctIndex = 0): GameItem {
  return {
    id: `TAR-11-ataturk-inkilaplari#${index}`,
    subjectSlug: "tarih",
    subjectLabel: "Tarih",
    topicSlug: "TAR-11-ataturk-inkilaplari",
    topicTitle: "Atatürk İnkılapları",
    sectionTitle: `Bölüm ${index}`,
    prompt: `Soru ${index}?`,
    options: ["A", "B", "C", "D"],
    correctIndex,
    shape: "yil",
    explanation: { kind: "kural", text: "Kural" },
    timeLimitMs: 20_000,
    href: "/notlar/tarih/TAR-11-ataturk-inkilaplari",
  };
}

const ITEMS = Array.from({ length: 3 }, (_, i) => item(i + 1));

function reduceAll(state: RunState, events: RunEvent[]): RunState {
  return events.reduce(runReducer, state);
}

/** idle → loading → playing */
function playing(items = ITEMS): RunState {
  return reduceAll(createInitialState(), [
    { type: "START_LOADING", scope: { mode: "karisik" }, scopeLabel: "Karışık" },
    { type: "RUN_READY", runId: "run-1", items, now: 0 },
  ]);
}

describe("run-machine — geçişler", () => {
  it("idle durumunda başlar", () => {
    const state = createInitialState();
    expect(state.status).toBe("idle");
    expect(currentItem(state)).toBeNull();
    expect(isRunActive(state)).toBe(false);
  });

  it("START_LOADING → loading", () => {
    const state = runReducer(createInitialState(), {
      type: "START_LOADING",
      scope: { mode: "ders", subjectSlug: "tarih" },
      scopeLabel: "Tarih",
    });
    expect(state.status).toBe("loading");
    expect(state.scopeLabel).toBe("Tarih");
  });

  it("RUN_READY → playing ve ilk soruyu açar", () => {
    const state = playing();
    expect(state.status).toBe("playing");
    expect(state.runId).toBe("run-1");
    expect(currentItem(state)?.id).toBe(ITEMS[0].id);
    expect(state.questionStartedAt).toBe(0);
  });

  it("soru gelmezse hata durumuna geçer (uydurma soru üretmez)", () => {
    const state = reduceAll(createInitialState(), [
      { type: "START_LOADING", scope: { mode: "karisik" }, scopeLabel: "Karışık" },
      { type: "RUN_READY", runId: "run-1", items: [], now: 0 },
    ]);
    expect(state.status).toBe("error");
  });

  it("RUN_FAILED → error", () => {
    const state = reduceAll(createInitialState(), [
      { type: "START_LOADING", scope: { mode: "karisik" }, scopeLabel: "Karışık" },
      { type: "RUN_FAILED", message: "Oturum bulunamadı." },
    ]);
    expect(state.status).toBe("error");
    expect(state.error).toBe("Oturum bulunamadı.");
  });

  it("loading durumunda olmayan RUN_READY yok sayılır", () => {
    const state = createInitialState();
    expect(runReducer(state, { type: "RUN_READY", runId: "x", items: ITEMS, now: 0 })).toBe(state);
  });
});

describe("run-machine — cevaplama", () => {
  it("doğru cevap puanı ve komboyu artırır", () => {
    const state = runReducer(playing(), { type: "ANSWER", optionIndex: 0, now: 2_000 });

    expect(state.status).toBe("feedback");
    expect(state.combo).toBe(1);
    expect(state.score).toBe(100);
    expect(lastAnswer(state)).toMatchObject({ isCorrect: true, points: 100, elapsedMs: 2_000 });
  });

  it("ardışık doğrularda kombo bonusu birikir", () => {
    const state = reduceAll(playing(), [
      { type: "ANSWER", optionIndex: 0, now: 1_000 },
      { type: "NEXT", now: 1_100 },
      { type: "ANSWER", optionIndex: 0, now: 2_000 },
      { type: "NEXT", now: 2_100 },
      { type: "ANSWER", optionIndex: 0, now: 3_000 },
    ]);

    expect(state.combo).toBe(3);
    expect(state.bestCombo).toBe(3);
    expect(state.score).toBe(100 + 125 + 150);
  });

  it("yanlış cevap komboyu sıfırlar ama puanı düşürmez", () => {
    const state = reduceAll(playing(), [
      { type: "ANSWER", optionIndex: 0, now: 1_000 },
      { type: "NEXT", now: 1_100 },
      { type: "ANSWER", optionIndex: 2, now: 2_000 },
    ]);

    expect(state.combo).toBe(0);
    expect(state.bestCombo).toBe(1);
    expect(state.score).toBe(100);
    expect(lastAnswer(state)).toMatchObject({ isCorrect: false, points: 0, selectedIndex: 2 });
  });

  it("ÇİFT CEVAP engellenir — geri bildirimdeyken ikinci seçim hiçbir şey yapmaz", () => {
    const answered = runReducer(playing(), { type: "ANSWER", optionIndex: 0, now: 1_000 });
    const again = runReducer(answered, { type: "ANSWER", optionIndex: 1, now: 1_200 });

    expect(again).toBe(answered);
    expect(again.answers).toHaveLength(1);
    expect(again.score).toBe(100);
  });

  it("geçersiz şık indeksi yok sayılır", () => {
    const state = playing();
    expect(runReducer(state, { type: "ANSWER", optionIndex: 9, now: 1_000 })).toBe(state);
    expect(runReducer(state, { type: "ANSWER", optionIndex: -1, now: 1_000 })).toBe(state);
  });

  it("süre dolması cevapsız yanlış olarak kaydedilir", () => {
    const state = runReducer(playing(), { type: "TIMEOUT", now: 20_000 });

    expect(state.status).toBe("feedback");
    expect(lastAnswer(state)).toMatchObject({ selectedIndex: null, isCorrect: false, points: 0 });
    expect(state.combo).toBe(0);
  });

  it("geri bildirimdeyken gelen TIMEOUT yok sayılır", () => {
    const answered = runReducer(playing(), { type: "ANSWER", optionIndex: 0, now: 1_000 });
    expect(runReducer(answered, { type: "TIMEOUT", now: 30_000 })).toBe(answered);
  });
});

describe("run-machine — ilerleme ve bitiş", () => {
  it("NEXT bir sonraki soruya geçer ve süre sayacını sıfırlar", () => {
    const state = reduceAll(playing(), [
      { type: "ANSWER", optionIndex: 0, now: 1_000 },
      { type: "NEXT", now: 1_500 },
    ]);

    expect(state.status).toBe("playing");
    expect(state.index).toBe(1);
    expect(state.questionStartedAt).toBe(1_500);
    expect(currentItem(state)?.id).toBe(ITEMS[1].id);
  });

  it("son soruda NEXT turu bitirir", () => {
    const state = reduceAll(playing(), [
      { type: "ANSWER", optionIndex: 0, now: 1_000 },
      { type: "NEXT", now: 1_100 },
      { type: "ANSWER", optionIndex: 0, now: 2_000 },
      { type: "NEXT", now: 2_100 },
      { type: "ANSWER", optionIndex: 1, now: 3_000 },
      { type: "NEXT", now: 3_100 },
    ]);

    expect(state.status).toBe("finished");
    expect(state.runFinishedAt).toBe(3_100);
    expect(state.answers).toHaveLength(3);
    expect(state.index).toBe(2);
  });

  it("oynarken gelen NEXT yok sayılır (soru atlanamaz)", () => {
    const state = playing();
    expect(runReducer(state, { type: "NEXT", now: 500 })).toBe(state);
  });

  it("tur özeti cevap kayıtlarıyla tutarlıdır", () => {
    const state = reduceAll(playing(), [
      { type: "ANSWER", optionIndex: 0, now: 1_000 },
      { type: "NEXT", now: 1_100 },
      { type: "ANSWER", optionIndex: 3, now: 2_000 },
      { type: "NEXT", now: 2_100 },
      { type: "ANSWER", optionIndex: 0, now: 3_000 },
      { type: "NEXT", now: 3_100 },
    ]);

    const summary = runSummary(state);
    expect(summary.correctCount).toBe(2);
    expect(summary.wrongCount).toBe(1);
    expect(summary.accuracy).toBe(67);
    expect(summary.isPerfect).toBe(false);
    expect(summary.totalScore).toBe(state.score);
  });

  it("kusursuz turda toplam skor kusursuz bonusunu içerir", () => {
    const state = reduceAll(playing(), [
      { type: "ANSWER", optionIndex: 0, now: 1_000 },
      { type: "NEXT", now: 1_100 },
      { type: "ANSWER", optionIndex: 0, now: 2_000 },
      { type: "NEXT", now: 2_100 },
      { type: "ANSWER", optionIndex: 0, now: 3_000 },
      { type: "NEXT", now: 3_100 },
    ]);

    expect(runSummary(state).isPerfect).toBe(true);
    expect(runSummary(state).totalScore).toBe(100 + 125 + 150 + 250);
  });
});

describe("run-machine — çıkış onayı", () => {
  it("aktif turda çıkış onayı açılır", () => {
    const state = runReducer(playing(), { type: "EXIT_REQUEST" });
    expect(state.exitPrompt).toBe(true);
    expect(state.status).toBe("playing");
  });

  it("geri bildirim ekranında da açılır", () => {
    const state = reduceAll(playing(), [
      { type: "ANSWER", optionIndex: 0, now: 1_000 },
      { type: "EXIT_REQUEST" },
    ]);
    expect(state.exitPrompt).toBe(true);
  });

  it("tur yokken çıkış onayı sorulmaz (kullanıcı boşuna durdurulmaz)", () => {
    const idle = createInitialState();
    expect(runReducer(idle, { type: "EXIT_REQUEST" }).exitPrompt).toBe(false);

    const finished = reduceAll(playing([item(1)]), [
      { type: "ANSWER", optionIndex: 0, now: 1_000 },
      { type: "NEXT", now: 1_100 },
    ]);
    expect(finished.status).toBe("finished");
    expect(runReducer(finished, { type: "EXIT_REQUEST" }).exitPrompt).toBe(false);
  });

  it("EXIT_CANCEL onayı kapatır, ilerlemeyi korur", () => {
    const state = reduceAll(playing(), [
      { type: "ANSWER", optionIndex: 0, now: 1_000 },
      { type: "EXIT_REQUEST" },
      { type: "EXIT_CANCEL" },
    ]);

    expect(state.exitPrompt).toBe(false);
    expect(state.status).toBe("feedback");
    expect(state.score).toBe(100);
  });
});

describe("run-machine — tekrar oynama", () => {
  it("RESET temiz bir idle durumu verir", () => {
    const played = reduceAll(playing(), [{ type: "ANSWER", optionIndex: 0, now: 1_000 }]);
    const reset = runReducer(played, { type: "RESET", scope: { mode: "karisik" }, scopeLabel: "Karışık" });

    expect(reset).toEqual(createInitialState({ mode: "karisik" }, "Karışık"));
    expect(reset.score).toBe(0);
    expect(reset.answers).toEqual([]);
  });

  it("bitmiş turdan yeni tur başlatılabilir", () => {
    const finished = reduceAll(playing([item(1)]), [
      { type: "ANSWER", optionIndex: 0, now: 1_000 },
      { type: "NEXT", now: 1_100 },
    ]);
    const next = runReducer(finished, {
      type: "START_LOADING",
      scope: { mode: "ders", subjectSlug: "tarih" },
      scopeLabel: "Tarih",
    });

    expect(next.status).toBe("loading");
    expect(next.score).toBe(0);
  });

  it("aktif tur devam ederken yeni tur sessizce başlatılamaz", () => {
    const state = playing();
    expect(
      runReducer(state, { type: "START_LOADING", scope: { mode: "karisik" }, scopeLabel: "Karışık" }),
    ).toBe(state);
  });
});
