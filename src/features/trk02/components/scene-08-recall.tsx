"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import type { Trk02WorkbookCard } from "@/app/(app)/notlar/lesson/trk02-data";
import { ArrowLeft, ArrowRight } from "lucide-react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

interface Scene08RecallProps {
  cards: Trk02WorkbookCard[];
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
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, ease: "power2.out" }
      );

      tl.fromTo(
        headingRef.current,
        { opacity: 0, y: 40 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.1
      );

      tl.fromTo(
        focusBoxRef.current,
        { opacity: 0, y: 35, scale: 0.98 },
        { opacity: 1, y: 0, scale: 1, ease: "power2.out" },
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
      className="trk02-scene trk02-recall-scene"
      aria-label="Aktif Hatırlama & Cümlede Anlam Pekiştirme"
    >
      <div className="trk02-container">
        {/* Eyebrow with Entrance Animation */}
        <div ref={eyebrowRef} className="trk02-eyebrow">
          <span>08 · HATIRLA & PEKİŞTİR</span>
        </div>

        {/* Section Heading */}
        <h2 ref={headingRef} className="trk02-section-heading">
          Öğrendiklerini test et.
        </h2>

        {/* Minimal Focus Area with Entrance Animation */}
        <div ref={focusBoxRef} className="trk02-recall-focus">
          <div className="trk02-recall-counter tabular-nums">
            {currentIndex + 1} / {totalCards}
          </div>

          {/* Question */}
          <div className="trk02-recall-question">
            &ldquo;{current.question}&rdquo;
          </div>

          {/* Answer Toggle Area */}
          <div
            className={`trk02-recall-answer-box ${isRevealed ? "revealed" : ""}`}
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
              <div className="trk02-answer-text">
                <span className="trk02-answer-label">Doğru Cevap:</span>
                <p className="trk02-answer-p">{current.answer}</p>
              </div>
            ) : (
              <div className="trk02-reveal-cue">
                <span>Cevabı görmek için tıkla ya da Space&apos;e bas</span>
              </div>
            )}
          </div>

          {/* Minimal Controls */}
          <div className="trk02-recall-nav-row">
            <button
              type="button"
              onClick={handlePrev}
              className="trk02-recall-btn"
              aria-label="Önceki Soru"
            >
              ← Önceki
            </button>

            <button
              type="button"
              onClick={() => setIsRevealed(!isRevealed)}
              className="trk02-recall-btn trk02-btn-center"
            >
              {isRevealed ? "Gizle" : "Cevabı Göster"}
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="trk02-recall-btn"
              aria-label="Sonraki Soru"
            >
              Sonraki →
            </button>
          </div>
        </div>

        {/* Quiet Outro / Navigation to next topic */}
        <div className="trk02-outro-bridge">
          <Link href={subjectHref} className="trk02-outro-link">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>{subjectLabel} Listesine Dön</span>
          </Link>

          {next && (
            <Link href={next.href} className="trk02-outro-link trk02-outro-next">
              <span>Sonraki: <strong>{next.title}</strong></span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
