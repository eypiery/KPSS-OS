"use client";

import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AnswerRecord, GameItem } from "../../engine/types";

type FeedbackBarProps = {
  item: GameItem;
  answer: AnswerRecord;
  isLast: boolean;
  onNext: () => void;
};

const EXPLANATION_LABEL: Record<GameItem["explanation"]["kind"], string> = {
  hata: "Sık yapılan hata",
  kural: "Kural",
};

/**
 * Geri bildirim şeridi.
 *
 * RİTİM KARARI: doğru cevap kısa bir onay alır ve tur kendiliğinden akar
 * (bkz. `hizli-tur-client`). YANLIŞ cevap ise durur ve ÖĞRETİR — ekrana
 * dersin KENDİ yazılmış açıklaması gelir ("Sık yapılan hata" varsa o, yoksa
 * bölümün kuralı). Burada hiçbir metin üretilmez; açıklama yoksa yalnızca
 * doğru şık gösterilir (o da `QuestionStage` tarafında işaretlidir).
 *
 * Bu asimetri oyunun temposunu kurar: doğru bilirsen hızlısın, yanılırsan
 * bir saniye durup öğrenirsin.
 */
export function FeedbackBar({ item, answer, isLast, onNext }: FeedbackBarProps) {
  const timedOut = answer.selectedIndex === null;
  const headline = answer.isCorrect ? "Doğru" : timedOut ? "Süre doldu" : "Yanlış";

  return (
    <section className="oyun-shell" aria-label="Cevap geri bildirimi">
      <div className="oyun-feedback">
        <div className="oyun-feedback-body">
          <p
            className="text-sm font-semibold"
            style={{ color: answer.isCorrect ? "var(--oyun-correct-ink)" : "var(--oyun-wrong-ink)" }}
            role="status"
          >
            {headline}
            {answer.isCorrect && (
              <span className="ml-2 font-medium text-muted-foreground tabular-nums">
                +{answer.points}
                {answer.comboAfter > 1 && ` · ×${answer.comboAfter} seri`}
              </span>
            )}
          </p>

          {!answer.isCorrect && (
            <>
              <p className="oyun-feedback-label mt-3">{EXPLANATION_LABEL[item.explanation.kind]}</p>
              <p className="oyun-feedback-text">{item.explanation.text}</p>
              <Link
                href={item.href}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                <BookOpen className="size-3.5" aria-hidden />
                {item.topicTitle} · {item.sectionTitle}
              </Link>
            </>
          )}
        </div>

        <Button size="lg" onClick={onNext} autoFocus={!answer.isCorrect} className="ml-auto min-h-11 px-4">
          {isLast ? "Turu bitir" : "Devam"}
          <ArrowRight className="size-4" aria-hidden />
        </Button>
      </div>
    </section>
  );
}
