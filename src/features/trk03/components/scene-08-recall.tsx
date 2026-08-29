"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import type { Trk03WorkbookCard } from "@/app/(app)/notlar/lesson/trk03-data";
import { ArrowLeft, ArrowRight } from "lucide-react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

interface Scene08RecallProps {
  cards: Trk03WorkbookCard[];
  subjectHref: string;
  subjectLabel: string;
  next: { href: string; title: string } | null;
}

export function Scene08Recall({
  cards,
  subjectHref,
  subjectLabel,
  next,
}: Scene08RecallProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusBoxRef = useRef<HTMLDivElement>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isRevealed, setIsRevealed] = useState(false);

  const totalCards = cards.length;
  const current = cards[currentIndex] || cards[0];

  const handleNext = useCallback(() => {
    setIsRevealed(false);
    setCurrentIndex((prev) => (prev + 1 < totalCards ? prev + 1 : 0));
  }, [totalCards]);

  const handlePrev = useCallback(() => {
    setIsRevealed(false);
    setCurrentIndex((prev) => (prev - 1 >= 0 ? prev - 1 : totalCards - 1));
  }, [totalCards]);

  // Entrance animation
  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: containerRef.current,
          start: "top 85%",
          end: "top 55%",
          scrub: 0.5,
        },
      });

      tl.fromTo(
        eyebrowRef.current,
        { opacity: 0, y: 25 },
        { opacity: 1, y: 0, ease: "power2.out" }
      );

      tl.fromTo(
        headingRef.current,
        { opacity: 0, y: 35 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.1
      );

      tl.fromTo(
        focusBoxRef.current,
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.2
      );
    }, containerRef);

    return () => ctx.revert();
  }, []);

  // Keyboard shortcuts (Space, Arrow keys)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        setIsRevealed((prev) => !prev);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        handleNext();
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleNext, handlePrev]);

  return (
    <section
      id="scene-08"
      ref={containerRef}
      className="trk03-scene"
      aria-label="Aktif Hatırlama & Paragraf Pekiştirme"
    >
      <div className="trk03-container">
        {/* Eyebrow */}
        <div ref={eyebrowRef} className="trk03-eyebrow">
          <span>08 · HATIRLA & PEKİŞTİR</span>
        </div>

        {/* Section Heading */}
        <h2 ref={headingRef} className="trk03-section-heading">
          Öğrendiklerini test et.
        </h2>

        {/* Minimal Focus Area */}
        <div ref={focusBoxRef} className="trk03-recall-focus">
          <div className="trk03-recall-counter tabular-nums">
            {currentIndex + 1} / {totalCards}
          </div>

          {/* Question */}
          <div className="trk03-recall-question">
            &ldquo;{current.question}&rdquo;
          </div>

          {/* Answer Toggle Area */}
          <div
            className={`trk03-recall-answer-box ${isRevealed ? "revealed" : ""}`}
            onClick={() => setIsRevealed(!isRevealed)}
            role="button"
            tabIndex={0}
            aria-label={isRevealed ? "Cevabı gizle" : "Cevabı gör"}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setIsRevealed(!isRevealed);
              }
            }}
          >
            {isRevealed ? (
              <div className="trk03-answer-text">
                <span className="trk03-answer-label">Doğru Cevap:</span>
                <p className="trk03-answer-p">{current.answer}</p>
              </div>
            ) : (
              <div className="trk03-reveal-cue">
                <span>Cevabı görmek için tıkla ya da Space&apos;e bas</span>
              </div>
            )}
          </div>

          {/* Minimal Controls */}
          <div className="trk03-recall-nav-row">
            <button
              type="button"
              onClick={handlePrev}
              className="trk03-recall-btn"
              aria-label="Önceki Soru"
            >
              ← Önceki
            </button>

            <button
              type="button"
              onClick={() => setIsRevealed(!isRevealed)}
              className="trk03-recall-btn trk03-btn-center"
            >
              {isRevealed ? "Gizle" : "Cevabı Göster"}
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="trk03-recall-btn"
              aria-label="Sonraki Soru"
            >
              Sonraki →
            </button>
          </div>
        </div>

        {/* Outro / Bridge to TRK-04 */}
        <div className="trk03-outro-bridge">
          <Link href={subjectHref} className="trk03-outro-link">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>{subjectLabel} Listesine Dön</span>
          </Link>

          {next && (
            <Link href={next.href} className="trk03-outro-link trk03-outro-next">
              <span>Sonraki: <strong>{next.title}</strong></span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
