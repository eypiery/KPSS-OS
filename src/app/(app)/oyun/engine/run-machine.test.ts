import { describe, expect, it } from "vitest";
import type { GameResultDto, GameSessionItemDto, SubmitGameAnswerResponse } from "@kpss/contracts";
import {
  canAnswer,
  createInitialState,
  currentItem,
  isLastItem,
  isRunActive,
  lastAnswer,
  runReducer,
  type RunEvent,
  type RunState,
} from "./run-machine";

const SESSION_ID = "11111111-2222-3333-4444-555555555555";

function item(index: number): GameSessionItemDto {
  return {
    itemId: `TAR-11-ataturk-inkilaplari#${index}`,
    subjectSlug: "tarih",
    subjectLabel: "Tarih",
    topicSlug: "TAR-11-ataturk-inkilaplari",
    topicTitle: "Atatürk İnkılapları",
    sectionTitle: `Bölüm ${index}`,
    prompt: `Soru ${index}?`,
    options: ["A", "B", "C", "D"],
    shape: "yil",
    timeLimitMs: 20_000,
    href: "/notlar/tarih/TAR-11-ataturk-inkilaplari",
  };
}

const ITEMS = Array.from({ length: 3 }, (_, i) => item(i + 1));

/** Sunucu cevap yanıtı — istemcinin ASLA hesaplamadığı alanlar. */
function answerResponse(over: Partial<SubmitGameAnswerResponse> = {}): SubmitGameAnswerResponse {
  return {
    sessionId: SESSION_ID,
    itemId: ITEMS[0].itemId,
    isCorrect: true,
    correctIndex: 0,
    explanation: { kind: "kural", text: "Kural metni" },
    pointsAwarded: 100,
    comboAfter: 1,
    currentTotalScore: 100,
    answeredCount: 1,
    totalCount: 3,
    isSessionFinished: false,
    ...over,
  };
}

function result(over: Partial<GameResultDto> = {}): GameResultDto {
  return {
    sessionId: SESSION_ID,
    userId: "server-derived",
    mode: "hizli-tur",
    scope: { mode: "karisik" },
    correctCount: 3,
    wrongCount: 0,
    accuracy: 100,
    bestCombo: 3,
    basePoints: 300,
    comboPoints: 75,
    perfectBonus: 250,
    totalScore: 625,
    isPerfect: true,
    durationMs: 9000,
    createdAt: new Date(0).toISOString(),
    ...over,
  };
}

function reduceAll(state: RunState, events: RunEvent[]): RunState {
  return events.reduce(runReducer, state);
}

function playing(items = ITEMS): RunState {
  return reduceAll(createInitialState(), [
    { type: "START_LOADING", scope: { mode: "karisik" }, scopeLabel: "Karışık" },
    { type: "RUN_READY", sessionId: SESSION_ID, items, now: 0 },
  ]);
}

/** playing → submitting → feedback (tek cevap turu). */
function answered(state: RunState, optionIndex: number, response: SubmitGameAnswerResponse, at = 1_000): RunState {
  return reduceAll(state, [
    { type: "ANSWER_SUBMIT", optionIndex, now: at },
    { type: "ANSWER_RESOLVED", response, now: at },
  ]);
}

describe("run-machine — oturum yaşam döngüsü", () => {
  it("idle durumunda başlar", () => {
    const state = createInitialState();
    expect(state.status).toBe("idle");
    expect(state.sessionId).toBeNull();
    expect(currentItem(state)).toBeNull();
    expect(isRunActive(state)).toBe(false);
  });

  it("RUN_READY sunucu oturum kimliğini saklar", () => {
    const state = playing();
    expect(state.status).toBe("playing");
    expect(state.sessionId).toBe(SESSION_ID);
    expect(currentItem(state)?.itemId).toBe(ITEMS[0].itemId);
  });

  it("sunucu soru döndürmezse hata durumuna geçer (yerel soru üretilmez)", () => {
    const state = reduceAll(createInitialState(), [
      { type: "START_LOADING", scope: { mode: "karisik" }, scopeLabel: "Karışık" },
      { type: "RUN_READY", sessionId: SESSION_ID, items: [], now: 0 },
    ]);
    expect(state.status).toBe("error");
  });

  it("RUN_FAILED servis hatasını yüzeye çıkarır", () => {
    const state = reduceAll(createInitialState(), [
      { type: "START_LOADING", scope: { mode: "karisik" }, scopeLabel: "Karışık" },
      { type: "RUN_FAILED", message: "Oyun servisine ulaşılamıyor." },
    ]);
    expect(state.status).toBe("error");
    expect(state.error).toBe("Oyun servisine ulaşılamıyor.");
  });
});

describe("run-machine — cevap sunucudan gelir", () => {
  it("ANSWER_SUBMIT önce submitting durumuna geçer, puan DEĞİŞMEZ", () => {
    const state = runReducer(playing(), { type: "ANSWER_SUBMIT", optionIndex: 0, now: 1_000 });

    expect(state.status).toBe("submitting");
    expect(state.pendingSelection).toBe(0);
    expect(state.score).toBe(0);
    expect(state.answers).toHaveLength(0);
  });

  it("puan, kombo ve doğruluk SUNUCU yanıtından alınır", () => {
    const state = answered(playing(), 2, answerResponse({ isCorrect: true, correctIndex: 2, pointsAwarded: 175, comboAfter: 4, currentTotalScore: 640 }));

    expect(state.status).toBe("feedback");
    expect(state.score).toBe(640);
    expect(state.combo).toBe(4);
    expect(state.bestCombo).toBe(4);
    expect(lastAnswer(state)).toMatchObject({
      selectedIndex: 2,
      isCorrect: true,
      correctIndex: 2,
      points: 175,
      comboAfter: 4,
      elapsedMs: 1_000,
    });
  });

  it("sunucu yanlış derse istemci itiraz etmez — seçim doğruyla eşleşse bile", () => {
    // İstemci yerel karşılaştırma YAPMAZ: sunucu ne derse o.
    const state = answered(playing(), 0, answerResponse({ isCorrect: false, correctIndex: 0, pointsAwarded: 0, comboAfter: 0, currentTotalScore: 0 }));

    expect(lastAnswer(state)?.isCorrect).toBe(false);
    expect(state.score).toBe(0);
    expect(state.combo).toBe(0);
  });

  it("yanlış cevap komboyu sunucunun bildirdiği gibi sıfırlar, puanı düşürmez", () => {
    const first = answered(playing(), 0, answerResponse({ comboAfter: 1, currentTotalScore: 100 }));
    const next = reduceAll(first, [{ type: "NEXT", now: 1_100 }]);
    const second = answered(next, 3, answerResponse({ itemId: ITEMS[1].itemId, isCorrect: false, pointsAwarded: 0, comboAfter: 0, currentTotalScore: 100 }), 2_000);

    expect(second.combo).toBe(0);
    expect(second.bestCombo).toBe(1);
    expect(second.score).toBe(100);
  });

  it("süre dolması seçimsiz cevap olarak gönderilir", () => {
    const state = answered(playing(), null as unknown as number, answerResponse({ isCorrect: false, pointsAwarded: 0, comboAfter: 0, currentTotalScore: 0 }), 20_000);

    expect(lastAnswer(state)).toMatchObject({ selectedIndex: null, isCorrect: false, points: 0 });
  });

  it("açıklama sunucu yanıtından taşınır (istemci üretmez)", () => {
    const state = answered(playing(), 1, answerResponse({ explanation: { kind: "hata", text: "Sık yapılan hata" } }));
    expect(lastAnswer(state)?.explanation).toEqual({ kind: "hata", text: "Sık yapılan hata" });
  });

  it("ANSWER_FAILED servis hatasını yüzeye çıkarır", () => {
    const submitting = runReducer(playing(), { type: "ANSWER_SUBMIT", optionIndex: 0, now: 1_000 });
    const failed = runReducer(submitting, { type: "ANSWER_FAILED", message: "Ulaşılamıyor." });

    expect(failed.status).toBe("error");
    expect(failed.error).toBe("Ulaşılamıyor.");
  });
});

describe("run-machine — çift puanlama engeli (katman 1)", () => {
  it("submitting sırasında ikinci cevap YOK SAYILIR (ikinci istek atılmaz)", () => {
    const submitting = runReducer(playing(), { type: "ANSWER_SUBMIT", optionIndex: 0, now: 1_000 });
    const again = runReducer(submitting, { type: "ANSWER_SUBMIT", optionIndex: 1, now: 1_050 });

    expect(again).toBe(submitting);
    expect(again.pendingSelection).toBe(0);
  });

  it("feedback sırasında gelen cevap YOK SAYILIR", () => {
    const state = answered(playing(), 0, answerResponse());
    const again = runReducer(state, { type: "ANSWER_SUBMIT", optionIndex: 2, now: 1_200 });

    expect(again).toBe(state);
    expect(again.answers).toHaveLength(1);
    expect(again.score).toBe(100);
  });

  it("canAnswer yalnızca playing durumunda true — UI aynı kaynağı kullanır", () => {
    const play = playing();
    expect(canAnswer(play)).toBe(true);
    expect(canAnswer(runReducer(play, { type: "ANSWER_SUBMIT", optionIndex: 0, now: 1 }))).toBe(false);
    expect(canAnswer(answered(play, 0, answerResponse()))).toBe(false);
  });

  it("ikinci ANSWER_RESOLVED yok sayılır (yinelenen yanıt skoru ikilemez)", () => {
    const state = answered(playing(), 0, answerResponse());
    const duplicate = runReducer(state, { type: "ANSWER_RESOLVED", response: answerResponse(), now: 1_500 });

    expect(duplicate).toBe(state);
    expect(duplicate.answers).toHaveLength(1);
  });

  it("geçersiz şık indeksi istek başlatmaz", () => {
    const state = playing();
    expect(runReducer(state, { type: "ANSWER_SUBMIT", optionIndex: 9, now: 1_000 })).toBe(state);
    expect(runReducer(state, { type: "ANSWER_SUBMIT", optionIndex: -1, now: 1_000 })).toBe(state);
  });
});

describe("run-machine — ilerleme ve sunucu sonucu", () => {
  it("NEXT bir sonraki soruya geçer ve seçimi temizler", () => {
    const state = reduceAll(answered(playing(), 0, answerResponse()), [{ type: "NEXT", now: 1_500 }]);

    expect(state.status).toBe("playing");
    expect(state.index).toBe(1);
    expect(state.pendingSelection).toBeNull();
    expect(state.questionStartedAt).toBe(1_500);
  });

  it("son sorudan sonra finishing durumuna geçer — tur HENÜZ bitmedi", () => {
    let state = playing([item(1)]);
    state = answered(state, 0, answerResponse({ isSessionFinished: true }));
    state = runReducer(state, { type: "NEXT", now: 2_000 });

    expect(state.status).toBe("finishing");
    expect(state.result).toBeNull();
    expect(isLastItem(answered(playing([item(1)]), 0, answerResponse()))).toBe(true);
  });

  it("RESULT_READY sunucunun dondurduğu sonucu OTORİTE kabul eder", () => {
    let state = playing([item(1)]);
    state = answered(state, 0, answerResponse({ currentTotalScore: 100 }));
    state = runReducer(state, { type: "NEXT", now: 2_000 });
    state = runReducer(state, { type: "RESULT_READY", result: result({ totalScore: 625, bestCombo: 3 }), now: 2_100 });

    expect(state.status).toBe("finished");
    // İstemcinin biriktirdiği 100 değil, SUNUCUNUN 625'i gösterilir.
    expect(state.score).toBe(625);
    expect(state.bestCombo).toBe(3);
    expect(state.result?.isPerfect).toBe(true);
    expect(state.runFinishedAt).toBe(2_100);
  });

  it("RESULT_FAILED hata durumuna düşer, sahte sonuç uydurulmaz", () => {
    let state = playing([item(1)]);
    state = answered(state, 0, answerResponse());
    state = runReducer(state, { type: "NEXT", now: 2_000 });
    state = runReducer(state, { type: "RESULT_FAILED", message: "Sonuç alınamadı." });

    expect(state.status).toBe("error");
    expect(state.result).toBeNull();
  });

  it("oynarken gelen NEXT yok sayılır (soru atlanamaz)", () => {
    const state = playing();
    expect(runReducer(state, { type: "NEXT", now: 500 })).toBe(state);
  });
});

describe("run-machine — çıkış onayı", () => {
  it("aktif turda açılır", () => {
    expect(runReducer(playing(), { type: "EXIT_REQUEST" }).exitPrompt).toBe(true);
  });

  it("cevap gönderilirken de açılır", () => {
    const submitting = runReducer(playing(), { type: "ANSWER_SUBMIT", optionIndex: 0, now: 1 });
    expect(runReducer(submitting, { type: "EXIT_REQUEST" }).exitPrompt).toBe(true);
  });

  it("tur yokken sorulmaz", () => {
    expect(runReducer(createInitialState(), { type: "EXIT_REQUEST" }).exitPrompt).toBe(false);
  });

  it("EXIT_CANCEL ilerlemeyi korur", () => {
    const state = reduceAll(answered(playing(), 0, answerResponse()), [
      { type: "EXIT_REQUEST" },
      { type: "EXIT_CANCEL" },
    ]);
    expect(state.exitPrompt).toBe(false);
    expect(state.status).toBe("feedback");
    expect(state.score).toBe(100);
  });
});

describe("run-machine — tekrar oynama", () => {
  it("RESET temiz idle durumu verir", () => {
    const played = answered(playing(), 0, answerResponse());
    const reset = runReducer(played, { type: "RESET", scope: { mode: "karisik" }, scopeLabel: "Karışık" });

    expect(reset).toEqual(createInitialState({ mode: "karisik" }, "Karışık"));
    expect(reset.sessionId).toBeNull();
  });

  it("tekrar oynamak YENİ oturum ister (eski sessionId taşınmaz)", () => {
    let state = playing([item(1)]);
    state = answered(state, 0, answerResponse());
    state = runReducer(state, { type: "NEXT", now: 2_000 });
    state = runReducer(state, { type: "RESULT_READY", result: result(), now: 2_100 });

    const replay = runReducer(state, { type: "START_LOADING", scope: { mode: "karisik" }, scopeLabel: "Karışık" });
    expect(replay.status).toBe("loading");
    expect(replay.sessionId).toBeNull();
    expect(replay.score).toBe(0);
    expect(replay.answers).toEqual([]);
  });

  it("aktif tur sürerken yeni tur başlatılamaz", () => {
    const state = playing();
    expect(runReducer(state, { type: "START_LOADING", scope: { mode: "karisik" }, scopeLabel: "Karışık" })).toBe(state);
  });
});
