import { pointsForCorrect, summarizeRun, type RunSummary } from "./scoring";
import type { AnswerRecord, GameItem, RunScope } from "./types";

/**
 * TUR DURUM MAKİNESİ — açık, deterministik, saf.
 *
 * Oyun bir "boolean yığını" olarak kurulmaz. Ekranın ne göstereceği TEK bir
 * `status` alanından okunur ve her geçiş burada, tek yerde tanımlıdır:
 *
 *   idle ──START_LOADING──► loading ──RUN_READY──► playing
 *                              │                     │
 *                              └──RUN_FAILED──► error│
 *                                                    │ ANSWER / TIMEOUT
 *                                                    ▼
 *                                                 feedback
 *                                                    │ NEXT
 *                                        ┌───────────┴───────────┐
 *                                        ▼                       ▼
 *                                     playing                finished
 *
 * KURAL: `status` ile uyuşmayan her olay SESSİZCE YOK SAYILIR (aynı state
 * nesnesi döner). Çift cevap engeli bunun doğal sonucudur — `feedback`
 * durumundayken gelen ikinci `ANSWER` hiçbir şey yapmaz; ayrı bir
 * "cevaplandı mı?" bayrağı YOKTUR.
 *
 * Reducer zaman okumaz: `now` her zaman olayla birlikte gelir. Böylece
 * tüm süre davranışı (geçen süre, zaman aşımı) testte belirlenebilir.
 */

export type RunStatus = "idle" | "loading" | "playing" | "feedback" | "finished" | "error";

export type RunState = {
  status: RunStatus;
  runId: string | null;
  scope: RunScope;
  scopeLabel: string;
  items: GameItem[];
  /** Aktif sorunun sırası (0 tabanlı). */
  index: number;
  answers: AnswerRecord[];
  score: number;
  combo: number;
  bestCombo: number;
  /** Aktif sorunun ekrana geldiği an (ms) — geçen süre bundan ölçülür. */
  questionStartedAt: number | null;
  runStartedAt: number | null;
  runFinishedAt: number | null;
  /** Çıkış onayı görünüyor mu? Yalnızca aktif turda açılabilir. */
  exitPrompt: boolean;
  error: string | null;
};

export type RunEvent =
  | { type: "START_LOADING"; scope: RunScope; scopeLabel: string }
  | { type: "RUN_READY"; runId: string; items: GameItem[]; now: number }
  | { type: "RUN_FAILED"; message: string }
  | { type: "ANSWER"; optionIndex: number; now: number }
  | { type: "TIMEOUT"; now: number }
  | { type: "NEXT"; now: number }
  | { type: "EXIT_REQUEST" }
  | { type: "EXIT_CANCEL" }
  | { type: "RESET"; scope: RunScope; scopeLabel: string };

export const DEFAULT_SCOPE: RunScope = { mode: "karisik" };

export function createInitialState(scope: RunScope = DEFAULT_SCOPE, scopeLabel = "Karışık"): RunState {
  return {
    status: "idle",
    runId: null,
    scope,
    scopeLabel,
    items: [],
    index: 0,
    answers: [],
    score: 0,
    combo: 0,
    bestCombo: 0,
    questionStartedAt: null,
    runStartedAt: null,
    runFinishedAt: null,
    exitPrompt: false,
    error: null,
  };
}

/** Aktif soru — `playing`/`feedback` dışında `null`. */
export function currentItem(state: RunState): GameItem | null {
  return state.items[state.index] ?? null;
}

/** Son verilen cevap — geri bildirim ekranı bunu okur. */
export function lastAnswer(state: RunState): AnswerRecord | null {
  return state.answers[state.answers.length - 1] ?? null;
}

/** Tur devam ediyor mu? (Çıkış onayı ve sayfadan ayrılma uyarısı için.) */
export function isRunActive(state: RunState): boolean {
  return state.status === "playing" || state.status === "feedback";
}

export function runSummary(state: RunState): RunSummary {
  return summarizeRun(state.answers, state.items.length);
}

/** Ortak cevap kaydı — hem seçim hem zaman aşımı buradan geçer. */
function recordAnswer(state: RunState, optionIndex: number | null, now: number): RunState {
  const item = currentItem(state);
  if (!item) return state;

  const isCorrect = optionIndex !== null && optionIndex === item.correctIndex;
  const combo = isCorrect ? state.combo + 1 : 0;
  const points = isCorrect ? pointsForCorrect(combo) : 0;
  const elapsedMs = state.questionStartedAt === null ? 0 : Math.max(0, now - state.questionStartedAt);

  const answer: AnswerRecord = {
    itemId: item.id,
    selectedIndex: optionIndex,
    isCorrect,
    points,
    comboAfter: combo,
    elapsedMs,
  };

  return {
    ...state,
    status: "feedback",
    answers: [...state.answers, answer],
    score: state.score + points,
    combo,
    bestCombo: Math.max(state.bestCombo, combo),
  };
}

export function runReducer(state: RunState, event: RunEvent): RunState {
  switch (event.type) {
    case "START_LOADING": {
      // Yalnızca tur DIŞINDAyken yeni tur istenebilir; aktif turu bir
      // "başla" tıklaması sessizce silemez.
      if (isRunActive(state)) return state;
      return {
        ...createInitialState(event.scope, event.scopeLabel),
        status: "loading",
      };
    }

    case "RUN_READY": {
      if (state.status !== "loading") return state;
      if (event.items.length === 0) {
        return { ...state, status: "error", error: "Bu kapsamda oynanabilir soru bulunamadı." };
      }
      return {
        ...state,
        status: "playing",
        runId: event.runId,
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

    case "ANSWER": {
      // Çift cevap engeli: `feedback` durumunda bu dal hiç çalışmaz.
      if (state.status !== "playing") return state;
      const item = currentItem(state);
      if (!item) return state;
      if (event.optionIndex < 0 || event.optionIndex >= item.options.length) return state;
      return recordAnswer(state, event.optionIndex, event.now);
    }

    case "TIMEOUT": {
      if (state.status !== "playing") return state;
      return recordAnswer(state, null, event.now);
    }

    case "NEXT": {
      if (state.status !== "feedback") return state;
      const nextIndex = state.index + 1;
      if (nextIndex >= state.items.length) {
        return { ...state, status: "finished", runFinishedAt: event.now, exitPrompt: false };
      }
      return { ...state, status: "playing", index: nextIndex, questionStartedAt: event.now };
    }

    case "EXIT_REQUEST": {
      // Onay yalnızca gerçekten kaybedilecek bir ilerleme varken sorulur.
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
