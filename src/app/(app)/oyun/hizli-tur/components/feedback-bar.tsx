"use client";

import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AnswerRecord, RunItem } from "../../engine/types";

type FeedbackBarProps = {
  item: RunItem;
  answer: AnswerRecord;
  isLast: boolean;
  onNext: () => void;
};

const EXPLANATION_LABEL: Record<AnswerRecord["explanation"]["kind"], string> = {
  hata: "Sık yapılan hata",
  kural: "Kural",
};

/**
 * Geri bildirim şeridi.
 *
 * İÇERİK KAYNAĞI: Başlık (doğru/yanlış), doğru şık ve açıklama metninin
 * TAMAMI Game API'nin cevap yanıtından gelir (`AnswerRecord`). İstemci
 * hiçbir açıklama üretmez ve doğruluğu kendi hesaplamaz.
 *
 * RİTİM: Doğru cevap kısa bir onay alır ve tur kendiliğinden akar; YANLIŞ
 * cevap durur ve dersin KENDİ yazılmış açıklamasını okutur. Akışın hissi
 * bu asimetriden gelir.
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
              <p className="oyun-feedback-label mt-3">{EXPLANATION_LABEL[answer.explanation.kind]}</p>
              <p className="oyun-feedback-text">{answer.explanation.text}</p>
              <Link
                href={item.href}
                className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--oyun-accent)] sm:min-h-8"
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
