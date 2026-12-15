"use client";

import Link from "next/link";
import { BookOpen, Check, LayoutGrid, RotateCcw, Target, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AnswerRecord, RunItem, RunResult } from "../../engine/types";
import { useCountUp } from "../use-game-motion";

type ResultScreenProps = {
  /** Game API'nin DONDURDUĞU sonuç — ekrandaki tüm metrikler bundan okunur. */
  result: RunResult;
  items: readonly RunItem[];
  answers: readonly AnswerRecord[];
  scopeLabel: string;
  onReplay: () => void;
  onPracticeMistakes: (() => void) | null;
  onChangeScope: () => void;
};

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}dk ${seconds}sn` : `${seconds}sn`;
}

/**
 * Sonuç ekranı — turun karnesi ve tekrar oynama daveti.
 *
 * ══ OTORİTE ═══════════════════════════════════════════════════════════
 *
 * Skor, doğru/yanlış sayısı, isabet, en uzun seri, kusursuz bonusu ve
 * süre; hepsi `POST /v1/sessions/:id/finish` yanıtındaki `GameResultDto`
 * alanlarıdır. İstemci bu sayıların HİÇBİRİNİ yeniden hesaplamaz — tur
 * boyunca biriktirdiği yerel değerler yalnızca animasyon içindi ve burada
 * KULLANILMAZ. Bir uyuşmazlık olursa sunucu kazanır.
 *
 * Soru dökümü (aşağıdaki liste) sunucudan gelen cevap kayıtlarını
 * kullanır: doğru şık indeksi de, açıklama da Game API yanıtından gelmişti.
 */
export function ResultScreen({
  result,
  items,
  answers,
  scopeLabel,
  onReplay,
  onPracticeMistakes,
  onChangeScope,
}: ResultScreenProps) {
  const displayScore = useCountUp(result.totalScore, 900);
  const answerByItemId = new Map(answers.map((answer) => [answer.itemId, answer]));

  return (
    <div className="oyun-shell oyun-stage">
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <p className="oyun-eyebrow">
            <span className="font-semibold text-[var(--oyun-accent)]">Tur tamamlandı</span>
            <span aria-hidden>·</span>
            <span>{scopeLabel}</span>
          </p>

          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Tur özeti
          </h1>

          <p className="oyun-result-score">
            <span className="sr-only">Toplam puan: </span>
            {displayScore}
          </p>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            {result.isPerfect && (
              <span className="rounded-full border border-[var(--oyun-correct)] bg-[color-mix(in_srgb,var(--oyun-correct)_12%,var(--app-surface))] px-3 py-1 font-semibold text-[var(--oyun-correct-ink)] tabular-nums">
                Kusursuz tur · +{result.perfectBonus}
              </span>
            )}
            <span className="text-muted-foreground tabular-nums">
              {result.basePoints} taban + {result.comboPoints} seri
              {result.perfectBonus > 0 && ` + ${result.perfectBonus} kusursuz`}
            </span>
          </div>
        </div>

        {/* Turun tamamı tek şeritte — hangi soruda düştüğün görünür kalır. */}
        <div className="oyun-track" aria-hidden>
          {items.map((item) => (
            <span
              key={item.itemId}
              className="oyun-track-segment"
              data-state={answerByItemId.get(item.itemId)?.isCorrect ? "correct" : "wrong"}
            />
          ))}
        </div>

        <dl className="oyun-result-grid">
          <div className="oyun-result-cell">
            <dt className="text-xs text-muted-foreground">Doğru / Yanlış</dt>
            <dd className="oyun-result-value">
              <span className="text-[var(--oyun-correct-ink)]">{result.correctCount}</span>
              <span className="text-muted-foreground"> / </span>
              <span className="text-[var(--oyun-wrong-ink)]">{result.wrongCount}</span>
            </dd>
          </div>
          <div className="oyun-result-cell">
            <dt className="text-xs text-muted-foreground">İsabet</dt>
            <dd className="oyun-result-value">%{result.accuracy}</dd>
          </div>
          <div className="oyun-result-cell">
            <dt className="text-xs text-muted-foreground">En uzun seri</dt>
            <dd className="oyun-result-value">×{result.bestCombo}</dd>
          </div>
          <div className="oyun-result-cell">
            <dt className="text-xs text-muted-foreground">Süre</dt>
            <dd className="oyun-result-value">{formatDuration(result.durationMs)}</dd>
          </div>
        </dl>

        <div className="flex flex-wrap gap-2.5">
          <Button size="lg" onClick={onReplay} data-primary-action className="min-h-11 px-5">
            <RotateCcw className="size-4" aria-hidden />
            Tekrar oyna
          </Button>
          {onPracticeMistakes && (
            <Button size="lg" variant="outline" onClick={onPracticeMistakes} className="min-h-11 px-5">
              <Target className="size-4" aria-hidden />
              Yanlışları çalış ({result.wrongCount})
            </Button>
          )}
          <Button size="lg" variant="outline" onClick={onChangeScope} className="min-h-11 px-5">
            <LayoutGrid className="size-4" aria-hidden />
            Başka konu seç
          </Button>
          {/* Gezinme bağlantısı — link semantiği korunur (bkz. `oyun/page.tsx`). */}
          <Link href="/oyun" className={cn(buttonVariants({ size: "lg", variant: "ghost" }), "min-h-11 px-5")}>
            Oyun Merkezi
          </Link>
        </div>

        <section className="flex flex-col gap-1" aria-label="Soru dökümü">
          <h2 className="oyun-feedback-label border-t border-[var(--oyun-line)] pt-5">Soru dökümü</h2>
          {items.map((item) => {
            const answer = answerByItemId.get(item.itemId);
            const correct = answer?.isCorrect ?? false;

            return (
              <div key={item.itemId} className="oyun-review-row">
                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full"
                    style={{
                      background: correct
                        ? "color-mix(in srgb, var(--oyun-correct) 14%, var(--app-surface))"
                        : "color-mix(in srgb, var(--oyun-wrong) 14%, var(--app-surface))",
                      color: correct ? "var(--oyun-correct-ink)" : "var(--oyun-wrong-ink)",
                    }}
                  >
                    {correct ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />}
                    <span className="sr-only">{correct ? "Doğru" : "Yanlış"}</span>
                  </span>
                  <p className="min-w-0 flex-1 text-sm font-medium">{item.prompt}</p>
                </div>

                {!correct && answer && (
                  <div className="pl-8 text-sm">
                    <p className="text-muted-foreground">
                      Senin cevabın:{" "}
                      <span className="text-[var(--oyun-wrong-ink)]">
                        {answer.selectedIndex === null ? "Süre doldu" : item.options[answer.selectedIndex]}
                      </span>
                    </p>
                    <p className="text-muted-foreground">
                      Doğru cevap:{" "}
                      <span className="text-[var(--oyun-correct-ink)]">{item.options[answer.correctIndex]}</span>
                    </p>
                  </div>
                )}

                <Link
                  href={item.href}
                  className="inline-flex min-h-10 w-fit items-center gap-1.5 rounded-md pl-8 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--oyun-accent)] sm:min-h-8"
                >
                  <BookOpen className="size-3.5" aria-hidden />
                  {item.subjectLabel} · {item.topicTitle}
                </Link>
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
