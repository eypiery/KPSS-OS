"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { startRun } from "../actions";
import type { GameCatalog } from "../content-source";
import { COMBO_CELEBRATION_THRESHOLD } from "../engine/scoring";
import {
  createInitialState,
  currentItem,
  isRunActive,
  lastAnswer,
  runReducer,
  runSummary,
} from "../engine/run-machine";
import { RUN_LENGTH, type RunScope } from "../engine/types";
import { celebrate } from "./celebrate";
import { ExitDialog } from "./components/exit-dialog";
import { FeedbackBar } from "./components/feedback-bar";
import { OPTION_KEYS, QuestionStage } from "./components/question-stage";
import { ResultScreen } from "./components/result-screen";
import { StartScreen } from "./components/start-screen";
import { RunHud } from "./components/run-hud";
import { usePrefersReducedMotion } from "./use-game-motion";

/**
 * HIZLI TUR — istemci düzenleyicisi.
 *
 * Sorumluluğu dar: durum makinesine olay göndermek, zamanlayıcıları kurmak
 * ve doğru ekranı seçmek. Oyun KURALLARI burada DEĞİL, `engine/*` içinde
 * yaşar (bu yüzden kurallar Node'da test edilebiliyor).
 *
 * AĞ: tur başına TEK sunucu çağrısı (`startRun`). Cevaplar, puan, kombo ve
 * geçişler tamamen yereldir; oyun döngüsünde ne istek ne de AI çağrısı var.
 *
 * TEMPO: doğru cevap kısa bir onaydan sonra KENDİLİĞİNDEN ilerler; yanlış
 * cevap durur ve açıklamayı okutur. Akışın hissi bu asimetriden gelir.
 */

/** Doğru cevabın ekranda kalma süresi — onayı görmeye yeter, akışı kesmez. */
const CORRECT_DWELL_MS = 1_100;
/** Süre çubuğunun "acele et" moduna geçtiği kalan süre. */
const URGENT_THRESHOLD_MS = 5_000;

type HizliTurClientProps = {
  catalog: GameCatalog;
  initialScope: RunScope;
  initialScopeLabel: string;
};

function scopeLabelOf(catalog: GameCatalog, scope: RunScope): string {
  if (scope.mode === "karisik") return "Karışık";
  const subject = catalog.subjects.find((entry) => entry.slug === scope.subjectSlug);
  if (!subject) return "Karışık";
  if (scope.mode === "ders") return subject.label;
  return subject.topics.find((topic) => topic.slug === scope.topicSlug)?.title ?? subject.label;
}

function scopeCountOf(catalog: GameCatalog, scope: RunScope): number {
  if (scope.mode === "karisik") return catalog.totalItems;
  const subject = catalog.subjects.find((entry) => entry.slug === scope.subjectSlug);
  if (!subject) return 0;
  if (scope.mode === "ders") return subject.itemCount;
  return subject.topics.find((topic) => topic.slug === scope.topicSlug)?.itemCount ?? 0;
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

  const { status, index, runId, items, answers, combo, score, exitPrompt, error } = state;
  const item = currentItem(state);
  const answer = lastAnswer(state);
  const summary = runSummary(state);

  const bestRef = useRef(0);
  const [sessionBest, setSessionBest] = useState(0);
  const [isSessionBest, setIsSessionBest] = useState(false);

  const scopeCount = scopeCountOf(catalog, scope);

  /* ── Tur başlatma (tek sunucu çağrısı) ──────────────────────────────── */

  const beginRun = useCallback(
    async (nextScope: RunScope) => {
      dispatch({ type: "START_LOADING", scope: nextScope, scopeLabel: scopeLabelOf(catalog, nextScope) });

      const result = await startRun(nextScope);
      if (!result.ok) {
        dispatch({ type: "RUN_FAILED", message: result.error });
        return;
      }
      dispatch({
        type: "RUN_READY",
        runId: result.data.runId,
        items: result.data.items,
        now: Date.now(),
      });
    },
    [catalog],
  );

  /* ── Soru süresi: tek setTimeout + tek CSS animasyonu ───────────────── */

  useEffect(() => {
    if (status !== "playing") return;
    const active = items[index];
    if (!active) return;

    setUrgent(false);
    const urgentAt = Math.max(0, active.timeLimitMs - URGENT_THRESHOLD_MS);
    const urgentTimer = window.setTimeout(() => setUrgent(true), urgentAt);
    const timeoutTimer = window.setTimeout(
      () => dispatch({ type: "TIMEOUT", now: Date.now() }),
      active.timeLimitMs,
    );

    return () => {
      window.clearTimeout(urgentTimer);
      window.clearTimeout(timeoutTimer);
    };
  }, [status, index, runId, items]);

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
    if (status !== "finished") return;

    const isNew = summary.totalScore > bestRef.current;
    if (isNew) bestRef.current = summary.totalScore;
    setSessionBest(bestRef.current);
    setIsSessionBest(isNew);

    if (reducedMotion || !summary.isPerfect) return;
    const canvas = confettiRef.current;
    if (!canvas) return;
    return celebrate(canvas, { count: 140, originY: 0.22 });
    // `summary` her render'da yeniden kurulur; tetikleyici tur bitişidir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, reducedMotion]);

  /* ── Eylemler ───────────────────────────────────────────────────────── */

  const requestExit = useCallback(() => {
    if (isRunActive(state)) dispatch({ type: "EXIT_REQUEST" });
    else router.push("/oyun");
  }, [state, router]);

  const practiceMistakes = useCallback(() => {
    const missed = items.filter((_, position) => !answers[position]?.isCorrect);
    if (missed.length === 0) return;

    const label = `${state.scopeLabel} · yanlışların`;
    dispatch({ type: "START_LOADING", scope: state.scope, scopeLabel: label });
    dispatch({
      type: "RUN_READY",
      runId: `${runId ?? "tur"}:yanlislar`,
      items: missed,
      now: Date.now(),
    });
  }, [items, answers, runId, state.scope, state.scopeLabel]);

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
          dispatch({ type: "ANSWER", optionIndex, now: Date.now() });
        }
        return;
      }

      if (event.key !== "Enter" && event.key !== " ") return;

      // Odaktaki bir düğme/bağlantı varsa tarayıcı zaten onu çalıştırır;
      // aynı tuşu iki kez yorumlamayız.
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, a, input, textarea, select")) return;

      event.preventDefault();
      if (status === "feedback") dispatch({ type: "NEXT", now: Date.now() });
      else if (status === "idle" && scopeCount >= RUN_LENGTH) void beginRun(scope);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [status, index, items, exitPrompt, requestExit, beginRun, scope, scopeCount]);

  /* ── Ekranlar ───────────────────────────────────────────────────────── */

  const durationMs = useMemo(
    () => (state.runStartedAt !== null && state.runFinishedAt !== null ? state.runFinishedAt - state.runStartedAt : null),
    [state.runStartedAt, state.runFinishedAt],
  );

  const showRun = status === "playing" || status === "feedback";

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
              key={`${runId}-${index}`}
              className="oyun-timer-fill"
              style={{ "--oyun-duration": `${item.timeLimitMs}ms` } as React.CSSProperties}
              data-paused={status === "feedback"}
              data-urgent={urgent && status === "playing"}
            />
          </div>

          <div className="oyun-shell oyun-stage">
            <QuestionStage
              item={item}
              selectedIndex={status === "feedback" ? (answer?.selectedIndex ?? null) : null}
              revealed={status === "feedback"}
              onSelect={(optionIndex) => dispatch({ type: "ANSWER", optionIndex, now: Date.now() })}
            />
          </div>

          {status === "feedback" && answer && (
            <FeedbackBar
              item={item}
              answer={answer}
              isLast={index === items.length - 1}
              onNext={() => dispatch({ type: "NEXT", now: Date.now() })}
            />
          )}
        </>
      )}

      {status === "finished" && (
        <ResultScreen
          summary={summary}
          items={items}
          answers={answers}
          scopeLabel={state.scopeLabel}
          durationMs={durationMs}
          sessionBest={sessionBest}
          isSessionBest={isSessionBest}
          onReplay={() => void beginRun(state.scope)}
          onPracticeMistakes={summary.wrongCount > 0 ? practiceMistakes : null}
          onChangeScope={() =>
            dispatch({ type: "RESET", scope, scopeLabel: scopeLabelOf(catalog, scope) })
          }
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
            if (status === "error") dispatch({ type: "RESET", scope: next, scopeLabel: scopeLabelOf(catalog, next) });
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
