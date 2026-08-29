"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import type { Trk04WorkbookCard } from "@/app/(app)/notlar/lesson/trk04-data";
import { ArrowLeft, ArrowRight } from "lucide-react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

interface Scene08RecallProps {
  cards: Trk04WorkbookCard[];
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
      className="trk04-scene"
      aria-label="Aktif Hatırlama & Sözel Mantık Pekiştirme"
    >
      <div className="trk04-container">
        {/* Eyebrow */}
        <div ref={eyebrowRef} className="trk04-eyebrow">
          <span>08 · HATIRLA & PEKİŞTİR</span>
        </div>

        {/* Section Heading */}
        <h2 ref={headingRef} className="trk04-section-heading">
          Mantık ilkelerini <span className="trk04-accent-indigo">test et.</span>
        </h2>

        {/* Minimal Focus Area */}
        <div ref={focusBoxRef} className="trk04-recall-focus">
          <div className="trk04-recall-counter tabular-nums">
            {currentIndex + 1} / {totalCards}
          </div>

          {/* Question */}
          <div className="trk04-recall-question">
            &ldquo;{current.question}&rdquo;
          </div>

          {/* Answer Toggle Area */}
          <div
            className={`trk04-recall-answer-box ${isRevealed ? "revealed" : ""}`}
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
              <div className="trk04-answer-text">
                <span className="trk04-answer-label">Doğru Cevap:</span>
                <p className="trk04-answer-p">{current.answer}</p>
              </div>
            ) : (
              <div className="trk04-reveal-cue">
                <span>Cevabı görmek için tıkla ya da Space&apos;e bas</span>
              </div>
            )}
          </div>

          {/* Minimal Controls */}
          <div className="trk04-recall-nav-row">
            <button
              type="button"
              onClick={handlePrev}
              className="trk04-recall-btn"
              aria-label="Önceki Soru"
            >
              ← Önceki
            </button>

            <button
              type="button"
              onClick={() => setIsRevealed(!isRevealed)}
              className="trk04-recall-btn trk04-btn-center"
            >
              {isRevealed ? "Gizle" : "Cevabı Göster"}
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="trk04-recall-btn"
              aria-label="Sonraki Soru"
            >
              Sonraki →
            </button>
          </div>
        </div>

        {/* Outro / Bridge to TRK-05 (Faz 2 Yazım Zinciri) */}
        <div className="trk04-outro-bridge">
          <Link href={subjectHref} className="trk04-outro-link">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>{subjectLabel} Listesine Dön</span>
          </Link>

          {next && (
            <Link href={next.href} className="trk04-outro-link trk04-outro-next">
              <span>Sonraki (Faz 2): <strong>{next.title}</strong></span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
