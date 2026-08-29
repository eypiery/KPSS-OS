"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene01Hero() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);

  const line1Ref = useRef<HTMLSpanElement>(null);
  const line2Ref = useRef<HTMLSpanElement>(null);
  const line3Ref = useRef<HTMLSpanElement>(null);

  const introTitleRef = useRef<HTMLDivElement>(null);
  const wordStageRef = useRef<HTMLDivElement>(null);

  const contextConcreteRef = useRef<HTMLDivElement>(null);
  const contextAbstractRef = useRef<HTMLDivElement>(null);
  const verdictRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: containerRef.current,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.6,
          pin: stickyRef.current,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
      });

      // Initial state
      gsap.set(line1Ref.current, { opacity: 1, y: 0 });
      gsap.set(line2Ref.current, { opacity: 0, y: 35 });
      gsap.set(line3Ref.current, { opacity: 0, y: 35 });

      gsap.set(wordStageRef.current, { opacity: 0, y: 35, pointerEvents: "none" });
      gsap.set(contextConcreteRef.current, { opacity: 1, y: 0 });
      gsap.set(contextAbstractRef.current, { opacity: 0, y: 25, pointerEvents: "none" });
      gsap.set(verdictRef.current, { opacity: 0, y: 15 });

      // 0.00 -> 0.20 : Reveal Line 2 ("Farklı bağlam.")
      tl.to(line2Ref.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.2,
      }, 0.08);

      // 0.20 -> 0.40 : Reveal Line 3 ("Farklı anlam.")
      tl.to(line3Ref.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.2,
      }, 0.22);

      // 0.40 -> 0.60 : Fade out the 3 thesis lines, slide in the Word Stage ("AĞIR")
      tl.to(introTitleRef.current, {
        opacity: 0,
        y: -35,
        ease: "power2.in",
        duration: 0.18,
      }, 0.42);

      tl.to(wordStageRef.current, {
        opacity: 1,
        y: 0,
        pointerEvents: "auto",
        ease: "power2.out",
        duration: 0.22,
      }, 0.48);

      // 0.60 -> 0.78 : Concrete context is active ("Ağır çanta")
      // 0.78 -> 0.92 : Morph "çanta" out, reveal "söz" while AĞIR stays anchored
      tl.to(contextConcreteRef.current, {
        opacity: 0,
        y: -25,
        pointerEvents: "none",
        ease: "power2.in",
        duration: 0.14,
      }, 0.76);

      tl.to(contextAbstractRef.current, {
        opacity: 1,
        y: 0,
        pointerEvents: "auto",
        ease: "power2.out",
        duration: 0.18,
      }, 0.82);

      // 0.92 -> 1.00 : Reveal bottom takeaway verdict
      tl.to(verdictRef.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.12,
      }, 0.92);
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-01"
      ref={containerRef}
      className="trk-scroll-pinned-section trk-hero-scrub-container"
      aria-label="Giriş: Aynı Sözcük"
    >
      <div ref={stickyRef} className="trk-sticky-viewport">
        <div className="trk-container trk-hero-center-stage">
          {/* Top Fixed Eyebrow - Never overlapped */}
          <div className="trk-hero-eyebrow-bar">
            <span className="trk-eyebrow">01 · TEMEL İLKE</span>
          </div>

          {/* Main Stage Arena situated cleanly below eyebrow */}
          <div className="trk-hero-content-viewport">
            {/* Phase A: Master Thesis Typographic Reveal */}
            <div ref={introTitleRef} className="trk-hero-intro-title">
              <h1 className="trk-display-title">
                <span ref={line1Ref} className="trk-hero-line">Aynı sözcük.</span>
                <span ref={line2Ref} className="trk-hero-line trk-accent-text">Farklı bağlam.</span>
                <span ref={line3Ref} className="trk-hero-line">Farklı anlam.</span>
              </h1>
            </div>

            {/* Phase B: Clean Morphing Stage with Single Fixed Anchor Word */}
            <div ref={wordStageRef} className="trk-hero-morph-stage">
              <div className="trk-morph-anchor-wrapper">
                {/* Anchor Word Header */}
                <div className="trk-monumental-word-header">
                  <span className="trk-word-anchor-tag">ÇAPA SÖZCÜK</span>
                  <div className="trk-monumental-word">AĞIR</div>
                </div>

                {/* Context Swap Arena */}
                <div className="trk-morph-arena">
                  {/* Context 1: Çanta (Gerçek) */}
                  <div ref={contextConcreteRef} className="trk-morph-card trk-card-concrete">
                    <div className="trk-morph-meta">
                      <span className="trk-morph-badge">01 · GERÇEK ANLAM</span>
                      <span className="trk-morph-rule">Kök Anlam (Fiziksel Kütle)</span>
                    </div>
                    <div className="trk-morph-sentence">
                      &ldquo;Ağır <strong>çanta</strong>.&rdquo;
                    </div>
                    <p className="trk-morph-desc">
                      Tartıda kilosu fazla olan, taşınması güç fiziksel ağırlık.
                    </p>
                  </div>

                  {/* Context 2: Söz (Mecaz) */}
                  <div ref={contextAbstractRef} className="trk-morph-card trk-card-abstract">
                    <div className="trk-morph-meta">
                      <span className="trk-morph-badge trk-badge-accent">02 · MECAZ ANLAM</span>
                      <span className="trk-morph-rule">Soyut Anlam (Duygusal Etki)</span>
                    </div>
                    <div className="trk-morph-sentence trk-accent-text">
                      &ldquo;Ağır <strong>söz</strong>.&rdquo;
                    </div>
                    <p className="trk-morph-desc">
                      Gönül kırıcı, incitici, insana dokunan ve üzüntü veren konuşma.
                    </p>
                  </div>
                </div>
              </div>

              {/* Takeaway Verdict */}
              <div ref={verdictRef} className="trk-morph-verdict">
                <span className="trk-verdict-pill">
                  Kelime aynı kaldı. Cümledeki bağlam değişince anlam tamamen dönüştü.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
