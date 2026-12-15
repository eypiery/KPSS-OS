"use client";

import { Flame, X } from "lucide-react";
import { COMBO_CELEBRATION_THRESHOLD, type AnswerRecord } from "../../engine/types";
import { useCountUp } from "../use-game-motion";

type RunHudProps = {
  answers: readonly AnswerRecord[];
  totalItems: number;
  index: number;
  score: number;
  combo: number;
  onExit: () => void;
};

type SegmentState = "correct" | "wrong" | "active" | "idle";

function segmentState(position: number, answers: readonly AnswerRecord[], index: number): SegmentState {
  const answer = answers[position];
  if (answer) return answer.isCorrect ? "correct" : "wrong";
  return position === index ? "active" : "idle";
}

/**
 * Turun üst çubuğu. Üç bilgi, tek satır: nereden çıkılır, nerede olduğun ve
 * ne kazandığın.
 *
 * "İz" (track) bilinçli olarak bir ilerleme çubuğu DEĞİLDİR: her segment
 * cevaplandığı anda doğru/yanlış olarak damgalanır, böylece turun geçmişi
 * ekranda kalır. Oyuncu "3 soru sonra 2 yanlışım var" bilgisini okumak için
 * hiçbir yere bakmak zorunda kalmaz.
 */
export function RunHud({ answers, totalItems, index, score, combo, onExit }: RunHudProps) {
  const displayScore = useCountUp(score);
  const isHot = combo >= COMBO_CELEBRATION_THRESHOLD;

  return (
    <header className="oyun-shell">
      <div className="oyun-hud">
        <div className="oyun-hud-side">
          <button
            type="button"
            onClick={onExit}
            aria-label="Turdan çık"
            className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--oyun-accent)] sm:min-h-9 sm:min-w-9"
          >
            <X className="size-4" aria-hidden />
            <span className="hidden sm:inline">Çık</span>
          </button>
          <span className="oyun-stat text-sm font-semibold text-muted-foreground tabular-nums">
            {Math.min(index + 1, totalItems)}
            <span className="text-xs font-normal"> / {totalItems}</span>
          </span>
        </div>

        {/* Masaüstünde iz ortada; mobilde HUD'un altına alınır (aşağı bkz). */}
        <div
          className="hidden flex-1 sm:flex"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={totalItems}
          aria-valuenow={answers.length}
          aria-label={`Tur ilerlemesi: ${totalItems} sorudan ${answers.length} tanesi cevaplandı`}
        >
          <div className="oyun-track">
            {Array.from({ length: totalItems }, (_, position) => (
              <span
                key={position}
                className="oyun-track-segment"
                data-state={segmentState(position, answers, index)}
              />
            ))}
          </div>
        </div>

        <div className="oyun-hud-side ml-auto gap-3">
          <span className="oyun-combo" data-hot={isHot} data-pop={combo > 1} key={`combo-${combo}`}>
            <Flame className="size-3.5" aria-hidden />
            <span className="sr-only">Kombo</span>×{Math.max(1, combo)}
          </span>
          <span className="oyun-stat oyun-score">
            <span className="sr-only">Puan: </span>
            {displayScore}
          </span>
        </div>
      </div>

      {/* Görünürlük `oyun.css`teki media query ile — bkz. `.oyun-track-mobile`. */}
      <div className="oyun-track oyun-track-mobile pb-3" aria-hidden>
        {Array.from({ length: totalItems }, (_, position) => (
          <span key={position} className="oyun-track-segment" data-state={segmentState(position, answers, index)} />
        ))}
      </div>
    </header>
  );
}
