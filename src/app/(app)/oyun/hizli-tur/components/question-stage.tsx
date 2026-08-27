"use client";

import { Check, Loader2, X } from "lucide-react";
import type { AnswerRecord, RunItem } from "../../engine/types";

/** Klavye kısayolları — ekranda görünen tuş kapağıyla birebir aynı. */
export const OPTION_KEYS = ["1", "2", "3", "4"] as const;

type QuestionStageProps = {
  item: RunItem;
  /** Sunucu yanıtı geldiyse dolu; doğru şık BİLGİSİ yalnızca burada bulunur. */
  answer: AnswerRecord | null;
  /** Cevap sunucuya gönderilirken ekranda işaretli tutulan seçim. */
  pendingSelection: number | null;
  submitting: boolean;
  disabled: boolean;
  onSelect: (index: number) => void;
};

type OptionResult = "correct" | "wrong" | "muted" | null;

/**
 * Şıkkın görsel durumu.
 *
 * DİKKAT: Doğru şık, `answer` GELMEDEN hesaplanamaz — istemcide cevap
 * anahtarı YOKTUR (`RunItem` = `GameSessionItemDto`, `correctIndex`
 * içermez). Gönderim sırasında yalnızca "seçildi" durumu gösterilir;
 * doğru/yanlış rengi ancak Game API yanıtladıktan sonra belirir.
 */
function optionResult(index: number, answer: AnswerRecord | null): OptionResult {
  if (!answer) return null;
  if (index === answer.correctIndex) return "correct";
  if (index === answer.selectedIndex) return "wrong";
  return "muted";
}

/**
 * Sahne: konu künyesi → soru → şıklar.
 *
 * Doğru/yanlış ASLA yalnızca renkle anlatılmaz; her işaretlenmiş şıkta
 * ikon ve metin de bulunur ("Doğru cevap" / "Senin cevabın").
 *
 * Kısa cevaplı sorular (yıl/sayı) iki sütuna geçer — hem oyunsu bir ritim
 * kurar hem gözle taranması hızlanır; uzun metinlerde tek sütun kalır ki
 * satır uzunluğu okunabilir sınırda kalsın.
 */
export function QuestionStage({
  item,
  answer,
  pendingSelection,
  submitting,
  disabled,
  onSelect,
}: QuestionStageProps) {
  const compact =
    (item.shape === "yil" || item.shape === "sayi") && item.options.every((option) => option.length <= 22);

  return (
    <div className="oyun-question flex flex-col gap-6" data-enter="true" key={item.itemId}>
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
          const result = optionResult(index, answer);
          const isChoice = index === (answer ? answer.selectedIndex : pendingSelection);
          const isPending = submitting && index === pendingSelection;

          return (
            <button
              key={option}
              type="button"
              className="oyun-option"
              style={{ "--oyun-index": index } as React.CSSProperties}
              data-result={result ?? undefined}
              data-pending={isPending || undefined}
              disabled={disabled}
              aria-disabled={disabled}
              onClick={() => onSelect(index)}
            >
              <span className="oyun-key" aria-hidden>
                {OPTION_KEYS[index]}
              </span>
              <span className="oyun-option-text">{option}</span>

              {isPending && (
                <span className="oyun-option-mark text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Kontrol ediliyor
                </span>
              )}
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
