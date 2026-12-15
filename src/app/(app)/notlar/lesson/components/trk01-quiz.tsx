"use client";

import { useState } from "react";
import type { Trk01WorkbookCard } from "../trk01-data";

type Trk01QuizProps = {
  cards: Trk01WorkbookCard[];
};

/** Aktif kartın arkasında görünen deste derinliği (yalnızca görsel). */
const DECK_DEPTH = 2;

/**
 * Aktif hatırlama — anlatımdan ayrı bir MOD.
 *
 * Liste değil deste: kartlar bir nesne gibi üst üste durur, öndeki kart
 * cevabıyla açılır ve sıradaki öne gelir. Zemin burada en dibe iner
 * (`data-act="night"` eşdeğeri) ve kompozisyon bilinçli olarak ortalanır —
 * sayfanın geri kalanı asimetrikken bu tekillik "mod değişti" sinyali verir.
 */
export function Trk01Quiz({ cards }: Trk01QuizProps) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const card = cards[index];
  if (!card) throw new Error(`TRK-01 workbook kartı bulunamadı: ${index + 1}`);

  const go = (next: number) => {
    setIndex(Math.min(Math.max(next, 0), cards.length - 1));
    setRevealed(false);
  };

  const behind = Math.min(DECK_DEPTH, cards.length - 1 - index);

  return (
    <section className="trk01-quiz" aria-label="Aktif hatırlama kartları">
      <div className="trk01-quiz-inner">
        <header className="trk01-quiz-head">
          <p className="trk01-eyebrow">Aktif hatırlama</p>
          <p className="trk01-quiz-count tabular-nums">
            <strong>{String(index + 1).padStart(2, "0")}</strong>
            <span>/ {String(cards.length).padStart(2, "0")}</span>
          </p>
        </header>

        <div className="trk01-deck">
          {/* Arkadaki kartlar yalnızca derinlik hissi için — içerik taşımaz. */}
          {Array.from({ length: behind }).map((_, i) => (
            <div key={i} className="trk01-deck-behind" style={{ "--i": i + 1 } as React.CSSProperties} aria-hidden="true" />
          ))}

          <article className="trk01-card" key={index} data-revealed={revealed}>
            <p className="trk01-card-q">{card.question}</p>
            <p className="trk01-card-a" data-revealed={revealed}>
              {card.answer}
            </p>
            {!revealed && (
              <button type="button" className="trk01-card-reveal" onClick={() => setRevealed(true)}>
                Cevabı gör
              </button>
            )}
          </article>
        </div>

        <nav className="trk01-quiz-nav" aria-label="Kart gezinme">
          <button type="button" onClick={() => go(index - 1)} disabled={index === 0}>
            Önceki
          </button>
          <button type="button" onClick={() => go(index + 1)} disabled={index === cards.length - 1}>
            Sonraki
          </button>
        </nav>
      </div>
    </section>
  );
}
