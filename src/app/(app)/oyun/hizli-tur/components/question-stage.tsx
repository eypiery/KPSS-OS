"use client";

import { Check, X } from "lucide-react";
import type { GameItem } from "../../engine/types";

/** Klavye kısayolları — ekranda görünen tuş kapağıyla birebir aynı. */
export const OPTION_KEYS = ["1", "2", "3", "4"] as const;

type QuestionStageProps = {
  item: GameItem;
  /** `null` = henüz cevaplanmadı. */
  selectedIndex: number | null;
  revealed: boolean;
  onSelect: (index: number) => void;
};

type OptionResult = "correct" | "wrong" | "muted" | null;

function optionResult(index: number, item: GameItem, selectedIndex: number | null, revealed: boolean): OptionResult {
  if (!revealed) return null;
  if (index === item.correctIndex) return "correct";
  if (index === selectedIndex) return "wrong";
  return "muted";
}

/**
 * Sahne: konu künyesi → soru → şıklar.
 *
 * Doğru/yanlış ASLA yalnızca renkle anlatılmaz; her işaretlenmiş şıkta ikon
 * ve metin de bulunur ("Doğru" / "Senin cevabın"). Böylece renk körlüğü ve
 * yüksek kontrast modlarında bilgi kaybolmaz.
 *
 * Kısa cevaplı sorular (yıl/sayı) iki sütuna geçer — hem oyunsu bir ritim
 * kurar hem gözle taranması hızlanır; uzun metinlerde tek sütun kalır ki
 * satır uzunluğu okunabilir sınırda kalsın.
 */
export function QuestionStage({ item, selectedIndex, revealed, onSelect }: QuestionStageProps) {
  const compact = (item.shape === "yil" || item.shape === "sayi") && item.options.every((option) => option.length <= 22);

  return (
    <div className="oyun-question flex flex-col gap-6" data-enter="true" key={item.id}>
      <div className="flex flex-col gap-3">
        <p className="oyun-eyebrow">
          <span className="font-semibold text-[var(--oyun-accent)]">{item.subjectLabel}</span>
          <span aria-hidden>·</span>
          <span className="truncate">{item.topicTitle}</span>
        </p>
        <h1 className="oyun-prompt">{item.prompt}</h1>
      </div>

      <div className="oyun-options" data-layout={compact ? "compact" : "roomy"}>
        {item.options.map((option, index) => {
          const result = optionResult(index, item, selectedIndex, revealed);
          const isChoice = index === selectedIndex;

          return (
            <button
              key={option}
              type="button"
              className="oyun-option"
              style={{ "--oyun-index": index } as React.CSSProperties}
              data-result={result ?? undefined}
              disabled={revealed}
              aria-disabled={revealed}
              onClick={() => onSelect(index)}
            >
              <span className="oyun-key" aria-hidden>
                {OPTION_KEYS[index]}
              </span>
              <span className="oyun-option-text">{option}</span>

              {result === "correct" && (
                <span className="oyun-option-mark text-[var(--oyun-correct-ink)]">
                  <Check className="size-4" aria-hidden />
                  {isChoice ? "Doğru" : "Doğru cevap"}
                </span>
              )}
              {result === "wrong" && (
                <span className="oyun-option-mark text-[var(--oyun-wrong-ink)]">
                  <X className="size-4" aria-hidden />
                  Senin cevabın
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
