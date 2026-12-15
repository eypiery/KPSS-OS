"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { finishGameSession, startGameSession, submitGameAnswer } from "../actions";
import { countScopeItems, describeScope, type GameCatalog } from "../scope";
import {
  canAnswer,
  createInitialState,
  currentItem,
  isLastItem,
  isRunActive,
  lastAnswer,
  runReducer,
} from "../engine/run-machine";
import { COMBO_CELEBRATION_THRESHOLD, RUN_LENGTH, type AnswerRecord, type RunItem, type RunScope } from "../engine/types";
import { celebrate } from "./celebrate";
import { ExitDialog } from "./components/exit-dialog";
import { FeedbackBar } from "./components/feedback-bar";
import { OPTION_KEYS, QuestionStage } from "./components/question-stage";
import { ResultScreen } from "./components/result-screen";
import { StartScreen } from "./components/start-screen";
import { RunHud } from "./components/run-hud";
import { usePrefersReducedMotion } from "./use-game-motion";

/**
 * HIZLI TUR — istemci düzenleyicisi (DAĞITIK MİMARİ).
 *
 * Sorumluluğu dar kaldı ama otoritesi kalmadı: durum makinesine olay
 * gönderir, zamanlayıcıları kurar, doğru ekranı seçer. Oyunun KURALLARI
 * artık burada da `engine/`de de DEĞİL, `services/game-api`dedir:
 *
 *   başlat  → startGameSession  → POST /v1/sessions
 *   cevapla → submitGameAnswer  → POST /v1/sessions/:id/answers
 *   bitir   → finishGameSession → POST /v1/sessions/:id/finish
 *
 * İstemcide kalan: hangi soru ekranda, hangi şık seçili, animasyon ve süre.
 *
 * ÇİFT İSTEK ENGELİ — İKİ KATMAN (durum makinesindeki iki katmana EK):
 *   a) `inFlightRef` senkron bayrağı: aynı tick içinde gelen ikinci tıklama
 *      React state'i güncellenmeden önce durdurulur, ikinci istek ATILMAZ.
 *   b) Reducer `ANSWER_SUBMIT`i yalnızca `playing`te kabul eder.
 *   (Sunucuda ayrıca `idempotencyKey` ile kayıt ikilenemez.)
 */

/** Doğru cevabın ekranda kalma süresi — onayı görmeye yeter, akışı kesmez. */
const CORRECT_DWELL_MS = 1_100;
/** Süre çubuğunun "acele et" moduna geçtiği kalan süre. */
const URGENT_THRESHOLD_MS = 5_000;

type HizliTurClientProps = {
  catalog: GameCatalog | null;
  initialScope: RunScope;
  initialScopeLabel: string;
};

/**
 * Yanlışların yoğunlaştığı alanı bir OYUN KAPSAMINA çevirir.
 *
 * Eski sürümde "yanlışları çalış" aynı 10 sorudan kaçırılanları yerel
 * olarak yeniden oynatıyordu. Bu artık mümkün DEĞİL: sorular ve puanlama
 * sunucunun; istemcinin kendi başına "sahte" bir tur kurması tam olarak
 * kaçındığımız şey olurdu. Bunun yerine, yanıldığın alana ODAKLANMIŞ
 * GERÇEK bir oturum açılır.
 */
function mistakeScope(
  items: readonly RunItem[],
  answers: readonly AnswerRecord[],
  catalog: GameCatalog | null,
): RunScope | null {
  const wrongIds = new Set(answers.filter((a) => !a.isCorrect).map((a) => a.itemId));
  const missed = items.filter((item) => wrongIds.has(item.itemId));
  if (missed.length === 0) return null;

  const topics = new Set(missed.map((item) => item.topicSlug));
  const subjects = new Set(missed.map((item) => item.subjectSlug));

  if (topics.size === 1 && subjects.size === 1) {
    const scope: RunScope = {
      mode: "konu",
      subjectSlug: missed[0].subjectSlug,
      topicSlug: missed[0].topicSlug,
    };
    if (countScopeItems(catalog, scope) >= RUN_LENGTH) return scope;
  }

  if (subjects.size === 1) {
    const scope: RunScope = { mode: "ders", subjectSlug: missed[0].subjectSlug };
    if (countScopeItems(catalog, scope) >= RUN_LENGTH) return scope;
  }

  return { mode: "karisik" };
}

export function HizliTurClient({ catalog, initialScope, initialScopeLabel }: HizliTurClientProps) {
  const router = useRouter();
  const reducedMotion = usePrefersReducedMotion();
  const confettiRef = useRef<HTMLCanvasElement>(null);

  const [state, dispatch] = useReducer(runReducer, undefined, () =>
    createInitialState(initialScope, initialScopeLabel),
  );
  const [scope, setScope] = useState<RunScope>(initialScope);
  const [urgent, setUrgent] = useState(false);

  const {
    status,
    index,
    sessionId,
    items,
    answers,
    combo,
    score,
    result,
    pendingSelection,
    exitPrompt,
    error,
  } = state;

  const item = currentItem(state);
  const answer = status === "feedback" ? lastAnswer(state) : null;

  // Senkron kilitler — React state'i beklemeden çift isteği keser.
  const stateRef = useRef(state);
  stateRef.current = state;
  const inFlightRef = useRef(false);
  const finishRef = useRef<string | null>(null);

  const scopeCount = countScopeItems(catalog, scope);
  const catalogReady = catalog !== null;

  /* ── Tur başlatma ───────────────────────────────────────────────────── */

  const beginRun = useCallback(
    async (nextScope: RunScope) => {
      if (isRunActive(stateRef.current)) return;

      inFlightRef.current = false;
      finishRef.current = null;
      dispatch({ type: "START_LOADING", scope: nextScope, scopeLabel: describeScope(catalog, nextScope) });

      const started = await startGameSession(nextScope);
      if (!started.ok) {
        dispatch({ type: "RUN_FAILED", message: started.error });
        return;
      }

      dispatch({
        type: "RUN_READY",
        sessionId: started.data.sessionId,
        items: started.data.items,
        now: Date.now(),
      });
    },
    [catalog],
  );

  /* ── Cevap: tek yetkili yol ─────────────────────────────────────────── */

  const answerQuestion = useCallback(async (optionIndex: number | null) => {
    const snapshot = stateRef.current;
    if (inFlightRef.current) return;
    if (!canAnswer(snapshot)) return;

    const active = currentItem(snapshot);
    if (!active || !snapshot.sessionId) return;
    if (optionIndex !== null && (optionIndex < 0 || optionIndex >= active.options.length)) return;

    inFlightRef.current = true;
    const now = Date.now();
    const elapsedMs = snapshot.questionStartedAt === null ? 0 : Math.max(0, now - snapshot.questionStartedAt);
    dispatch({ type: "ANSWER_SUBMIT", optionIndex, now });

    try {
      const submitted = await submitGameAnswer({
        sessionId: snapshot.sessionId,
        itemId: active.itemId,
        selectedIndex: optionIndex,
        elapsedMs,
      });

      if (!submitted.ok) {
        dispatch({ type: "ANSWER_FAILED", message: submitted.error });
        return;
      }
      dispatch({ type: "ANSWER_RESOLVED", response: submitted.data, now: Date.now() });
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  /* ── Turu kapat: sunucu sonucu otoritedir ───────────────────────────── */

  useEffect(() => {
    if (status !== "finishing" || !sessionId) return;
    if (finishRef.current === sessionId) return;
    finishRef.current = sessionId;

    void (async () => {
      const finished = await finishGameSession(sessionId);
      if (!finished.ok) {
        dispatch({ type: "RESULT_FAILED", message: finished.error });
        return;
      }
      dispatch({ type: "RESULT_READY", result: finished.data.result, now: Date.now() });
    })();
  }, [status, sessionId]);

  /* ── Soru süresi: tek setTimeout + tek CSS animasyonu ───────────────── */

  useEffect(() => {
    if (status !== "playing") return;
    const active = items[index];
    if (!active) return;

    setUrgent(false);
    const urgentAt = Math.max(0, active.timeLimitMs - URGENT_THRESHOLD_MS);
    const urgentTimer = window.setTimeout(() => setUrgent(true), urgentAt);
    const timeoutTimer = window.setTimeout(() => void answerQuestion(null), active.timeLimitMs);

    return () => {
      window.clearTimeout(urgentTimer);
      window.clearTimeout(timeoutTimer);
    };
  }, [status, index, sessionId, items, answerQuestion]);

  /* ── Doğru cevapta kendiliğinden ilerleme ───────────────────────────── */

  useEffect(() => {
    if (status !== "feedback") return;
    const last = answers[answers.length - 1];
    if (!last?.isCorrect) return;

    const timer = window.setTimeout(() => dispatch({ type: "NEXT", now: Date.now() }), CORRECT_DWELL_MS);
    return () => window.clearTimeout(timer);
  }, [status, answers]);

  /* ── Kutlama: yalnızca uzun seri ve kusursuz tur ────────────────────── */

  useEffect(() => {
    if (reducedMotion || status !== "feedback") return;
    if (combo === 0 || combo % COMBO_CELEBRATION_THRESHOLD !== 0) return;
    const canvas = confettiRef.current;
    if (!canvas) return;
    return celebrate(canvas, { count: 55, originY: 0.4 });
  }, [combo, status, reducedMotion]);

  useEffect(() => {
    if (status !== "finished" || reducedMotion || !result?.isPerfect) return;
    const canvas = confettiRef.current;
    if (!canvas) return;
    return celebrate(canvas, { count: 140, originY: 0.22 });
  }, [status, reducedMotion, result]);

  /* ── Eylemler ───────────────────────────────────────────────────────── */

  const requestExit = useCallback(() => {
    if (isRunActive(stateRef.current)) dispatch({ type: "EXIT_REQUEST" });
    else router.push("/oyun");
  }, [router]);

  const practiceScope = status === "finished" ? mistakeScope(items, answers, catalog) : null;

  /* ── Klavye ─────────────────────────────────────────────────────────── */

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "Escape") {
        if (exitPrompt) return; // Dialog kendi kapanışını yönetir.
        event.preventDefault();
        requestExit();
        return;
      }

      if (exitPrompt) return;

      if (status === "playing") {
        const active = items[index];
        if (!active) return;

        const numeric = OPTION_KEYS.indexOf(event.key as (typeof OPTION_KEYS)[number]);
        const alpha = ["a", "b", "c", "d"].indexOf(event.key.toLowerCase());
        const optionIndex = numeric >= 0 ? numeric : alpha;

        if (optionIndex >= 0 && optionIndex < active.options.length) {
          event.preventDefault();
          void answerQuestion(optionIndex);
        }
        return;
      }

      if (event.key !== "Enter" && event.key !== " ") return;

      // Odaktaki bir düğme/bağlantı varsa tarayıcı zaten onu çalıştırır.
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, a, input, textarea, select")) return;

      event.preventDefault();
      if (status === "feedback") dispatch({ type: "NEXT", now: Date.now() });
      else if (status === "idle" && catalogReady && scopeCount >= RUN_LENGTH) void beginRun(scope);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [status, index, items, exitPrompt, requestExit, beginRun, answerQuestion, scope, scopeCount, catalogReady]);

  /* ── Ekranlar ───────────────────────────────────────────────────────── */

  const showRun = status === "playing" || status === "submitting" || status === "feedback";

  return (
    <main className="oyun-arena" id="main-content">
      <canvas ref={confettiRef} className="oyun-confetti" aria-hidden />

      {showRun && item && (
        <>
          <RunHud
            answers={answers}
            totalItems={items.length}
            index={index}
            score={score}
            combo={combo}
            onExit={requestExit}
          />

          <div className="oyun-timer">
            <div
              key={`${sessionId}-${index}`}
              className="oyun-timer-fill"
              style={{ "--oyun-duration": `${item.timeLimitMs}ms` } as React.CSSProperties}
              data-paused={status !== "playing"}
              data-urgent={urgent && status === "playing"}
            />
          </div>

          <div className="oyun-shell oyun-stage">
            <QuestionStage
              item={item}
              answer={answer}
              pendingSelection={pendingSelection}
              submitting={status === "submitting"}
              disabled={status !== "playing"}
              onSelect={(optionIndex) => void answerQuestion(optionIndex)}
            />
          </div>

          {status === "feedback" && answer && (
            <FeedbackBar
              item={item}
              answer={answer}
              isLast={isLastItem(state)}
              onNext={() => dispatch({ type: "NEXT", now: Date.now() })}
            />
          )}
        </>
      )}

      {status === "finishing" && (
        <div className="oyun-shell oyun-stage">
          <p className="oyun-eyebrow" role="status">
            Hızlı Tur
          </p>
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
            Tur sonucu hesaplanıyor…
          </h1>
        </div>
      )}

      {status === "finished" && result && (
        <ResultScreen
          result={result}
          items={items}
          answers={answers}
          scopeLabel={state.scopeLabel}
          onReplay={() => void beginRun(state.scope)}
          onPracticeMistakes={practiceScope ? () => void beginRun(practiceScope) : null}
          onChangeScope={() => dispatch({ type: "RESET", scope, scopeLabel: describeScope(catalog, scope) })}
        />
      )}

      {(status === "idle" || status === "loading" || status === "error") && (
        <StartScreen
          catalog={catalog}
          scope={scope}
          scopeItemCount={scopeCount}
          loading={status === "loading"}
          error={status === "error" ? error : null}
          onScopeChange={(next) => {
            setScope(next);
            if (status === "error") {
              dispatch({ type: "RESET", scope: next, scopeLabel: describeScope(catalog, next) });
            }
          }}
          onStart={() => void beginRun(scope)}
        />
      )}

      <ExitDialog
        open={exitPrompt}
        answered={answers.length}
        total={items.length}
        onCancel={() => dispatch({ type: "EXIT_CANCEL" })}
        onConfirm={() => router.push("/oyun")}
      />
    </main>
  );
}
