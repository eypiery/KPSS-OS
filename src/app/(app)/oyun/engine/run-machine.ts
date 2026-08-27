import type { SubmitGameAnswerResponse } from "@kpss/contracts";
import { toAnswerRecord, type AnswerRecord, type RunItem, type RunResult, type RunScope } from "./types";

/**
 * TUR DURUM MAKİNESİ — açık, deterministik, saf.
 *
 * ══ DAĞITIK MİMARİ SONRASI ════════════════════════════════════════════
 *
 * Makine artık doğruluk/puan HESAPLAMAZ. Cevap vermek bir SUNUCU
 * ÇAĞRISIDIR, dolayısıyla iki yeni ara durum vardır: `submitting` ve
 * `finishing`. Ekranın ne göstereceği hâlâ tek bir `status` alanından
 * okunur:
 *
 *   idle ─START_LOADING→ loading ─RUN_READY→ playing
 *                           │                   │
 *                    RUN_FAILED             ANSWER_SUBMIT
 *                           ↓                   ↓
 *                         error             submitting ─ANSWER_FAILED→ error
 *                                               │
 *                                       ANSWER_RESOLVED
 *                                               ↓
 *                                           feedback
 *                                               │ NEXT
 *                                   ┌───────────┴───────────┐
 *                                   ↓                       ↓
 *                                playing                finishing
 *                                                           │ RESULT_READY
 *                                                           ↓
 *                                                        finished
 *
 * ÇİFT PUANLAMA ENGELİ — İKİ KATMANLI:
 *   1. Burada: `ANSWER_SUBMIT` YALNIZCA `playing` durumunda kabul edilir.
 *      Kullanıcı şıka iki kez tıklasa, Enter'a bassa veya 1-4 tuşlarını
 *      spam'lese ikinci olay `submitting`/`feedback` durumunda sessizce
 *      düşer; ikinci istek HİÇ ATILMAZ.
 *   2. Sunucuda: Game API aynı `itemId` için ikinci cevabı puanlamadan
 *      mevcut kaydı döndürür (idempotency). İstemci hatası olsa bile
 *      skor ikilenemez.
 *
 * Reducer zaman okumaz: `now` her zaman olayla birlikte gelir.
 */

export type RunStatus =
  | "idle"
  | "loading"
  | "playing"
  | "submitting"
  | "feedback"
  | "finishing"
  | "finished"
  | "error";

export type RunState = {
  status: RunStatus;
  /** Game API'nin ürettiği oturum kimliği. */
  sessionId: string | null;
  scope: RunScope;
  scopeLabel: string;
  items: RunItem[];
  index: number;
  answers: AnswerRecord[];
  /** Sunucunun bildirdiği toplam puan — istemci TOPLAMAZ. */
  score: number;
  combo: number;
  bestCombo: number;
  /** Sunucunun dondurduğu nihai sonuç; yalnızca `finished`te dolu. */
  result: RunResult | null;
  /** `submitting` sırasında ekranda işaretli tutulan seçim. */
  pendingSelection: number | null;
  questionStartedAt: number | null;
  runStartedAt: number | null;
  runFinishedAt: number | null;
  exitPrompt: boolean;
  error: string | null;
};

export type RunEvent =
  | { type: "START_LOADING"; scope: RunScope; scopeLabel: string }
  | { type: "RUN_READY"; sessionId: string; items: RunItem[]; scopeLabel?: string; now: number }
  | { type: "RUN_FAILED"; message: string }
  | { type: "ANSWER_SUBMIT"; optionIndex: number | null; now: number }
  | { type: "ANSWER_RESOLVED"; response: SubmitGameAnswerResponse; now: number }
  | { type: "ANSWER_FAILED"; message: string }
  | { type: "NEXT"; now: number }
  | { type: "RESULT_READY"; result: RunResult; now: number }
  | { type: "RESULT_FAILED"; message: string }
  | { type: "EXIT_REQUEST" }
  | { type: "EXIT_CANCEL" }
  | { type: "RESET"; scope: RunScope; scopeLabel: string };

export const DEFAULT_SCOPE: RunScope = { mode: "karisik" };

export function createInitialState(scope: RunScope = DEFAULT_SCOPE, scopeLabel = "Karışık"): RunState {
  return {
    status: "idle",
    sessionId: null,
    scope,
    scopeLabel,
    items: [],
    index: 0,
    answers: [],
    score: 0,
    combo: 0,
    bestCombo: 0,
    result: null,
    pendingSelection: null,
    questionStartedAt: null,
    runStartedAt: null,
    runFinishedAt: null,
    exitPrompt: false,
    error: null,
  };
}

export function currentItem(state: RunState): RunItem | null {
  return state.items[state.index] ?? null;
}

export function lastAnswer(state: RunState): AnswerRecord | null {
  return state.answers[state.answers.length - 1] ?? null;
}

/** Tur devam ediyor mu? (Çıkış onayı yalnızca bu durumda sorulur.) */
export function isRunActive(state: RunState): boolean {
  return state.status === "playing" || state.status === "submitting" || state.status === "feedback";
}

/** Aktif soru cevaplanabilir mi? Tek kaynak — UI de bunu kullanır. */
export function canAnswer(state: RunState): boolean {
  return state.status === "playing";
}

/** Bu, turun SON sorusu mu? */
export function isLastItem(state: RunState): boolean {
  return state.items.length > 0 && state.index === state.items.length - 1;
}

export function runReducer(state: RunState, event: RunEvent): RunState {
  switch (event.type) {
    case "START_LOADING": {
      // Aktif turu bir "başla" tıklaması sessizce silemez.
      if (isRunActive(state)) return state;
      return { ...createInitialState(event.scope, event.scopeLabel), status: "loading" };
    }

    case "RUN_READY": {
      if (state.status !== "loading") return state;
      if (event.items.length === 0) {
        return { ...state, status: "error", error: "Bu kapsamda oynanabilir soru bulunamadı." };
      }
      return {
        ...state,
        status: "playing",
        sessionId: event.sessionId,
        scopeLabel: event.scopeLabel ?? state.scopeLabel,
        items: event.items,
        index: 0,
        questionStartedAt: event.now,
        runStartedAt: event.now,
        error: null,
      };
    }

    case "RUN_FAILED": {
      if (state.status !== "loading") return state;
      return { ...state, status: "error", error: event.message };
    }

    case "ANSWER_SUBMIT": {
      // ÇİFT CEVAP ENGELİ (katman 1) — yalnızca `playing` kabul edilir.
      if (state.status !== "playing") return state;
      const item = currentItem(state);
      if (!item) return state;
      if (event.optionIndex !== null && (event.optionIndex < 0 || event.optionIndex >= item.options.length)) {
        return state;
      }
      return { ...state, status: "submitting", pendingSelection: event.optionIndex };
    }

    case "ANSWER_RESOLVED": {
      if (state.status !== "submitting") return state;

      const elapsedMs =
        state.questionStartedAt === null ? 0 : Math.max(0, event.now - state.questionStartedAt);
      const record = toAnswerRecord(event.response, state.pendingSelection, elapsedMs);

      return {
        ...state,
        status: "feedback",
        answers: [...state.answers, record],
        // Puan ve kombo SUNUCUDAN gelir — burada toplama/artırma yapılmaz.
        score: event.response.currentTotalScore,
        combo: event.response.comboAfter,
        bestCombo: Math.max(state.bestCombo, event.response.comboAfter),
      };
    }

    case "ANSWER_FAILED": {
      if (state.status !== "submitting") return state;
      return { ...state, status: "error", error: event.message, pendingSelection: null };
    }

    case "NEXT": {
      if (state.status !== "feedback") return state;
      const nextIndex = state.index + 1;
      if (nextIndex >= state.items.length) {
        // Sonuç sunucudan alınacak; tur burada BİTMİŞ SAYILMAZ.
        return { ...state, status: "finishing", exitPrompt: false };
      }
      return {
        ...state,
        status: "playing",
        index: nextIndex,
        pendingSelection: null,
        questionStartedAt: event.now,
      };
    }

    case "RESULT_READY": {
      if (state.status !== "finishing") return state;
      return {
        ...state,
        status: "finished",
        result: event.result,
        // Sunucu sonucu OTORİTEDİR: ekrandaki toplam da ondan okunur.
        score: event.result.totalScore,
        bestCombo: event.result.bestCombo,
        runFinishedAt: event.now,
        exitPrompt: false,
      };
    }

    case "RESULT_FAILED": {
      if (state.status !== "finishing") return state;
      return { ...state, status: "error", error: event.message };
    }

    case "EXIT_REQUEST": {
      if (!isRunActive(state)) return state;
      return { ...state, exitPrompt: true };
    }

    case "EXIT_CANCEL": {
      if (!state.exitPrompt) return state;
      return { ...state, exitPrompt: false };
    }

    case "RESET":
      return createInitialState(event.scope, event.scopeLabel);

    default:
      return state;
  }
}
