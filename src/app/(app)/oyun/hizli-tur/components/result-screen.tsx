"use client";

import Link from "next/link";
import { BookOpen, Check, LayoutGrid, RotateCcw, Target, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { RunSummary } from "../../engine/scoring";
import type { AnswerRecord, GameItem } from "../../engine/types";
import { useCountUp } from "../use-game-motion";

type ResultScreenProps = {
  summary: RunSummary;
  items: readonly GameItem[];
  answers: readonly AnswerRecord[];
  scopeLabel: string;
  durationMs: number | null;
  /** Bu OTURUMDAKİ en iyi skor — kalıcı değildir (bkz. aşağıdaki not). */
  sessionBest: number;
  isSessionBest: boolean;
  onReplay: () => void;
  onPracticeMistakes: (() => void) | null;
  onChangeScope: () => void;
};

function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}dk ${seconds}sn` : `${seconds}sn`;
}

/**
 * Sonuç ekranı — turun karnesi ve tekrar oynama daveti.
 *
 * KİŞİSEL REKOR NOTU: gösterilen "oturum rekoru" bilinçli olarak OTURUM
 * ÖMÜRLÜDÜR ve sayfa yenilenince sıfırlanır. Bu fazda oyun sonucu için
 * güvenilir bir sunucu sözleşmesi YOKTUR; sahte bir kalıcılık hissi vermek
 * yerine ne olduğu açıkça yazılır ("Bu oturum"). Kalıcı rekor/lider tablosu
 * için gereken sözleşme final raporda listelenmiştir.
 */
export function ResultScreen({
  summary,
  items,
  answers,
  scopeLabel,
  durationMs,
  sessionBest,
  isSessionBest,
  onReplay,
  onPracticeMistakes,
  onChangeScope,
}: ResultScreenProps) {
  const displayScore = useCountUp(summary.totalScore, 900);

  return (
    <div className="oyun-shell oyun-stage">
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <p className="oyun-eyebrow">
            <span className="font-semibold text-[var(--oyun-accent)]">Tur tamamlandı</span>
            <span aria-hidden>·</span>
            <span>{scopeLabel}</span>
          </p>

          <p className="oyun-result-score">
            <span className="sr-only">Toplam puan: </span>
            {displayScore}
          </p>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            {summary.isPerfect && (
              <span className="rounded-full border border-[color-mix(in_srgb,var(--oyun-correct)_45%,transparent)] bg-[color-mix(in_srgb,var(--oyun-correct)_14%,transparent)] px-3 py-1 font-semibold text-[var(--oyun-correct-ink)]">
                Kusursuz tur · +{summary.perfectBonus}
              </span>
            )}
            {isSessionBest && !summary.isPerfect && (
              <span className="rounded-full border border-[color-mix(in_srgb,var(--oyun-accent)_50%,transparent)] bg-[color-mix(in_srgb,var(--oyun-accent)_16%,transparent)] px-3 py-1 font-semibold">
                Bu oturumun en iyisi
              </span>
            )}
            <span className="text-muted-foreground tabular-nums">
              {summary.basePoints} taban + {summary.comboPoints} seri
              {summary.perfectBonus > 0 && ` + ${summary.perfectBonus} kusursuz`}
            </span>
          </div>
        </div>

        {/* Turun tamamı tek şeritte — hangi soruda düştüğün görünür kalır. */}
        <div className="oyun-track" aria-hidden>
          {items.map((item, index) => (
            <span
              key={item.id}
              className="oyun-track-segment"
              data-state={answers[index]?.isCorrect ? "correct" : "wrong"}
            />
          ))}
        </div>

        <dl className="oyun-result-grid">
          <div className="oyun-result-cell">
            <dt className="text-xs text-muted-foreground">Doğru / Yanlış</dt>
            <dd className="oyun-result-value">
              <span className="text-[var(--oyun-correct-ink)]">{summary.correctCount}</span>
              <span className="text-muted-foreground"> / </span>
              <span className="text-[var(--oyun-wrong-ink)]">{summary.wrongCount}</span>
            </dd>
          </div>
          <div className="oyun-result-cell">
            <dt className="text-xs text-muted-foreground">İsabet</dt>
            <dd className="oyun-result-value">%{summary.accuracy}</dd>
          </div>
          <div className="oyun-result-cell">
            <dt className="text-xs text-muted-foreground">En uzun seri</dt>
            <dd className="oyun-result-value">×{summary.bestCombo}</dd>
          </div>
          <div className="oyun-result-cell">
            <dt className="text-xs text-muted-foreground">Süre</dt>
            <dd className="oyun-result-value">{formatDuration(durationMs)}</dd>
          </div>
        </dl>

        <div className="flex flex-wrap gap-2.5">
          <Button size="lg" onClick={onReplay} className="min-h-11 px-5">
            <RotateCcw className="size-4" aria-hidden />
            Tekrar oyna
          </Button>
          {onPracticeMistakes && (
            <Button size="lg" variant="outline" onClick={onPracticeMistakes} className="min-h-11 px-5">
              <Target className="size-4" aria-hidden />
              Yanlışları çalış ({summary.wrongCount})
            </Button>
          )}
          <Button size="lg" variant="outline" onClick={onChangeScope} className="min-h-11 px-5">
            <LayoutGrid className="size-4" aria-hidden />
            Başka konu seç
          </Button>
          {/* Gezinme bağlantısı — link semantiği korunur (bkz. `oyun/page.tsx`). */}
          <Link
            href="/oyun"
            className={cn(buttonVariants({ size: "lg", variant: "ghost" }), "min-h-11 px-5")}
          >
            Oyun Merkezi
          </Link>
        </div>

        <p className="text-xs text-muted-foreground tabular-nums">
          Bu oturumun en iyi puanı: {sessionBest}. Oyun sonuçları henüz kaydedilmiyor; sayfayı yenilediğinde sıfırlanır.
        </p>

        <section className="flex flex-col gap-1" aria-label="Soru dökümü">
          <h2 className="oyun-feedback-label border-t border-[var(--oyun-line)] pt-5">Soru dökümü</h2>
          {items.map((item, index) => {
            const answer = answers[index];
            const correct = answer?.isCorrect ?? false;

            return (
              <div key={item.id} className="oyun-review-row">
                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full"
                    style={{
                      background: correct
                        ? "color-mix(in srgb, var(--oyun-correct) 18%, transparent)"
                        : "color-mix(in srgb, var(--oyun-wrong) 18%, transparent)",
                      color: correct ? "var(--oyun-correct-ink)" : "var(--oyun-wrong-ink)",
                    }}
                  >
                    {correct ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />}
                    <span className="sr-only">{correct ? "Doğru" : "Yanlış"}</span>
                  </span>
                  <p className="min-w-0 flex-1 text-sm font-medium">{item.prompt}</p>
                </div>

                {!correct && (
                  <div className="pl-8 text-sm">
                    <p className="text-muted-foreground">
                      Senin cevabın:{" "}
                      <span className="text-[var(--oyun-wrong-ink)]">
                        {answer?.selectedIndex === null || answer === undefined
                          ? "Süre doldu"
                          : item.options[answer.selectedIndex]}
                      </span>
                    </p>
                    <p className="text-muted-foreground">
                      Doğru cevap: <span className="text-[var(--oyun-correct-ink)]">{item.options[item.correctIndex]}</span>
                    </p>
                  </div>
                )}

                <Link
                  href={item.href}
                  className="inline-flex w-fit items-center gap-1.5 pl-8 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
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
