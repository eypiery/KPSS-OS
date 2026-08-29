"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene01Hero() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);

  const line1Ref = useRef<HTMLSpanElement>(null);
  const line2Ref = useRef<HTMLSpanElement>(null);

  const introTitleRef = useRef<HTMLDivElement>(null);
  const boardStageRef = useRef<HTMLDivElement>(null);

  const slot1Ref = useRef<HTMLDivElement>(null);
  const slot2Ref = useRef<HTMLDivElement>(null);
  const slot3Ref = useRef<HTMLDivElement>(null);
  const slot4Ref = useRef<HTMLDivElement>(null);
  const slot5Ref = useRef<HTMLDivElement>(null);

  const rule1Ref = useRef<HTMLDivElement>(null);
  const rule2Ref = useRef<HTMLDivElement>(null);
  const rule3Ref = useRef<HTMLDivElement>(null);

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

      gsap.set(boardStageRef.current, { opacity: 0, y: 35, pointerEvents: "none" });

      gsap.set(rule1Ref.current, { opacity: 0.3 });
      gsap.set(rule2Ref.current, { opacity: 0.3 });
      gsap.set(rule3Ref.current, { opacity: 0.3 });

      gsap.set(verdictRef.current, { opacity: 0, y: 15 });

      // 0.00 -> 0.25 : Reveal Line 2
      tl.to(line2Ref.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.25,
      }, 0.1);

      // 0.25 -> 0.45 : Fade out intro thesis, slide in Logic Board
      tl.to(introTitleRef.current, {
        opacity: 0,
        y: -35,
        ease: "power2.in",
        duration: 0.2,
      }, 0.32);

      tl.to(boardStageRef.current, {
        opacity: 1,
        y: 0,
        pointerEvents: "auto",
        ease: "power2.out",
        duration: 0.22,
      }, 0.4);

      // 0.45 -> 0.60 : Rule 1 applies (E locks into Slot 5)
      tl.to(rule1Ref.current, {
        opacity: 1,
        color: "#818cf8",
        duration: 0.15,
      }, 0.48);

      tl.to(slot5Ref.current, {
        backgroundColor: "rgba(52, 211, 153, 0.1)",
        borderColor: "rgba(52, 211, 153, 0.4)",
        duration: 0.18,
      }, 0.5);

      // 0.60 -> 0.75 : Rule 2 applies ([B][C] block in Slots 2 & 3)
      tl.to(rule2Ref.current, {
        opacity: 1,
        color: "#818cf8",
        duration: 0.15,
      }, 0.62);

      tl.to([slot2Ref.current, slot3Ref.current], {
        backgroundColor: "rgba(129, 140, 248, 0.1)",
        borderColor: "rgba(129, 140, 248, 0.4)",
        duration: 0.18,
      }, 0.64);

      // 0.75 -> 0.88 : Rule 3 applies (A not in 1 -> A in 4, D in 1)
      tl.to(rule3Ref.current, {
        opacity: 1,
        color: "#818cf8",
        duration: 0.15,
      }, 0.76);

      tl.to([slot1Ref.current, slot4Ref.current], {
        backgroundColor: "rgba(52, 211, 153, 0.1)",
        borderColor: "rgba(52, 211, 153, 0.4)",
        duration: 0.18,
      }, 0.78);

      // 0.88 -> 1.00 : Reveal bottom takeaway verdict
      tl.to(verdictRef.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.12,
      }, 0.9);
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-01"
      ref={containerRef}
      className="trk04-pinned-section trk04-hero-pinned"
      aria-label="Giriş: Kaostan Düzene Muhakeme"
    >
      <div ref={stickyRef} className="trk04-sticky-viewport">
        <div className="trk04-container trk04-hero-stage">
          {/* Top Fixed Eyebrow */}
          <div className="trk04-eyebrow-bar">
            <span className="trk04-eyebrow">01 · TEMEL İLKE</span>
          </div>

          {/* Main Stage Viewport situated cleanly below eyebrow */}
          <div className="trk04-hero-content-viewport">
            {/* Phase A: Master Thesis Reveal */}
            <div ref={introTitleRef} className="trk04-hero-intro-title">
              <h1 className="trk04-display-title">
                <span ref={line1Ref}>Sözel mantık formül değildir.</span>
                <span ref={line2Ref} className="trk04-accent-indigo">Öncüllerden kesin sonuca ulaşma sanatıdır.</span>
              </h1>
            </div>

            {/* Phase B: Interactive Logic Board Dissection */}
            <div ref={boardStageRef} className="trk04-hero-board-stage">
              <div className="trk04-logic-grid-board">
                {/* 5 Slots Rail */}
                <div className="trk04-slots-track">
                  <div ref={slot1Ref} className="trk04-slot-cell">
                    <span className="trk04-slot-num">SLOT 01</span>
                    <span className="trk04-slot-occupant">D</span>
                  </div>

                  <div ref={slot2Ref} className="trk04-slot-cell">
                    <span className="trk04-slot-num">SLOT 02</span>
                    <span className="trk04-slot-occupant">B</span>
                  </div>

                  <div ref={slot3Ref} className="trk04-slot-cell">
                    <span className="trk04-slot-num">SLOT 03</span>
                    <span className="trk04-slot-occupant">C</span>
                  </div>

                  <div ref={slot4Ref} className="trk04-slot-cell">
                    <span className="trk04-slot-num">SLOT 04</span>
                    <span className="trk04-slot-occupant">A</span>
                  </div>

                  <div ref={slot5Ref} className="trk04-slot-cell">
                    <span className="trk04-slot-num">SLOT 05</span>
                    <span className="trk04-slot-occupant">E</span>
                  </div>
                </div>

                {/* Applied Rules Stream */}
                <div className="trk04-hero-rules-stream">
                  <div ref={rule1Ref} className="trk04-hero-rule-item">
                    <span>•</span>
                    <span><strong>Kesin İpucu:</strong> &ldquo;E yalnızca 5. sırada yer almaktadır.&rdquo; (Slot 5 Kilitlendi)</span>
                  </div>

                  <div ref={rule2Ref} className="trk04-hero-rule-item">
                    <span>•</span>
                    <span><strong>Blok Kuralı:</strong> &ldquo;B, C&apos;den hemen öncedir.&rdquo; ([B][C] ayrılmaz ikili blok)</span>
                  </div>

                  <div ref={rule3Ref} className="trk04-hero-rule-item">
                    <span>•</span>
                    <span><strong>Olumsuz Kısıt:</strong> &ldquo;A ilk sırada değildir.&rdquo; (A ➔ Slot 4, Kalan D ➔ Slot 1)</span>
                  </div>
                </div>
              </div>

              {/* Takeaway Verdict */}
              <div ref={verdictRef} className="trk04-hero-verdict">
                <span className="trk04-verdict-pill">
                  Kurallar çözümü oluşturmaz; imkânsız olasılıkları eleyerek tek zorunlu gerçeği bırakır.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
