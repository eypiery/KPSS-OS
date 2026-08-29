"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene04BondTest() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);

  const eyebrowRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const ledeRef = useRef<HTMLParagraphElement>(null);
  const stageBoxRef = useRef<HTMLDivElement>(null);

  const phase1Ref = useRef<HTMLDivElement>(null);
  const phase2Ref = useRef<HTMLDivElement>(null);

  const lineIntactRef = useRef<HTMLDivElement>(null);
  const lineBrokenLeftRef = useRef<HTMLDivElement>(null);
  const lineBrokenRightRef = useRef<HTMLDivElement>(null);
  const brokenXRef = useRef<HTMLSpanElement>(null);

  const badgeIntactRef = useRef<HTMLSpanElement>(null);
  const badgeSeveredRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
      // 1. Entrance timeline when arriving from Scene 03
      const entranceTl = gsap.timeline({
        scrollTrigger: {
          trigger: containerRef.current,
          start: "top 85%",
          end: "top 45%",
          scrub: 0.5,
        },
      });

      entranceTl.fromTo(
        eyebrowRef.current,
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, ease: "power2.out" }
      );

      entranceTl.fromTo(
        questionRef.current,
        { opacity: 0, y: 40 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.1
      );

      entranceTl.fromTo(
        ledeRef.current,
        { opacity: 0, y: 25 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.2
      );

      entranceTl.fromTo(
        stageBoxRef.current,
        { opacity: 0, scale: 0.96, y: 30 },
        { opacity: 1, scale: 1, y: 0, ease: "power2.out" },
        0.25
      );

      // 2. Main Pinned Scrubbed Line Drawing & Severance Timeline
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
      gsap.set(lineIntactRef.current, { scaleX: 0, transformOrigin: "left center", opacity: 1 });
      gsap.set(badgeIntactRef.current, { opacity: 0, y: 10 });

      gsap.set(phase1Ref.current, { opacity: 1, y: 0, pointerEvents: "auto" });
      gsap.set(phase2Ref.current, { opacity: 0, y: 30, pointerEvents: "none" });

      gsap.set(lineBrokenLeftRef.current, { scaleX: 0, opacity: 0, transformOrigin: "left center" });
      gsap.set(lineBrokenRightRef.current, { scaleX: 0, opacity: 0, transformOrigin: "right center" });
      gsap.set(brokenXRef.current, { opacity: 0, scale: 0.5 });
      gsap.set(badgeSeveredRef.current, { opacity: 0, y: 10 });

      // 0.00 -> 0.35 : Draw the intact bond line from left to right
      tl.to(lineIntactRef.current, {
        scaleX: 1,
        ease: "power2.out",
        duration: 0.35,
      }, 0.05);

      tl.to(badgeIntactRef.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.15,
      }, 0.25);

      // 0.35 -> 0.55 : Transition from Phase 1 ("Çantanın gözü" / YAN) to Phase 2 ("Gözümden düştü" / MECAZ)
      tl.to(phase1Ref.current, {
        opacity: 0,
        y: -30,
        pointerEvents: "none",
        ease: "power2.in",
        duration: 0.15,
      }, 0.42);

      tl.to(lineIntactRef.current, {
        opacity: 0,
        duration: 0.1,
      }, 0.45);

      tl.to(badgeIntactRef.current, {
        opacity: 0,
        y: -10,
        duration: 0.1,
      }, 0.45);

      tl.to(phase2Ref.current, {
        opacity: 1,
        y: 0,
        pointerEvents: "auto",
        ease: "power2.out",
        duration: 0.2,
      }, 0.52);

      // 0.55 -> 0.75 : Show broken line drawing with gap and severance mark
      tl.to([lineBrokenLeftRef.current, lineBrokenRightRef.current], {
        scaleX: 1,
        opacity: 1,
        ease: "power2.out",
        duration: 0.2,
      }, 0.58);

      // Break animation: separate segments apart and reveal ╳
      tl.to(lineBrokenLeftRef.current, {
        x: -12,
        duration: 0.15,
      }, 0.7);

      tl.to(lineBrokenRightRef.current, {
        x: 12,
        duration: 0.15,
      }, 0.7);

      tl.to(brokenXRef.current, {
        opacity: 1,
        scale: 1,
        ease: "back.out(1.7)",
        duration: 0.15,
      }, 0.7);

      tl.to(badgeSeveredRef.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.15,
      }, 0.75);
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-04"
      ref={containerRef}
      className="trk-scroll-pinned-section trk-bond-scrub-container"
      aria-label="Bağ Sürüyor mu?"
    >
      <div ref={stickyRef} className="trk-sticky-viewport">
        <div className="trk-container trk-bond-scrub-layout">
          {/* Eyebrow with Entrance Animation */}
          <div ref={eyebrowRef} className="trk-eyebrow">
            <span>04 · EN KRİTİK AYRIM</span>
          </div>

          {/* Master Question with Entrance Animation */}
          <h2 ref={questionRef} className="trk-huge-question">
            Temel anlamla bağ <span className="trk-accent-text">sürüyor mu?</span>
          </h2>

          <p ref={ledeRef} className="trk-lede">
            Bağlantı hattını izleyin: Bağ sürüyorsa <strong>Yan Anlam</strong>, koptuğunda <strong>Mecaz Anlam</strong>.
          </p>

          {/* Dynamic Connection Stage with Entrance Animation */}
          <div ref={stageBoxRef} className="trk-bond-interactive-stage">
            {/* Phase 1: Yan Anlam (Çantanın Gözü - Bağ Sürüyor) */}
            <div ref={phase1Ref} className="trk-bond-phase trk-phase-intact">
              <div className="trk-bond-stage-layout">
                {/* Left Pole */}
                <div className="trk-pole-box">
                  <span className="pole-tag">KÖK ANLAM</span>
                  <div className="pole-term">GERÇEK</div>
                  <p className="pole-sub">GÖZ (Görme Organı)</p>
                </div>

                {/* Middle Chord: Live drawing line */}
                <div className="trk-chord-zone">
                  <div className="trk-chord-draw-wrapper">
                    <div ref={lineIntactRef} className="trk-chord-line-intact" />
                  </div>
                  <span ref={badgeIntactRef} className="chord-badge badge-success">
                    BAĞ SÜRÜYOR
                  </span>
                </div>

                {/* Right Pole */}
                <div className="trk-pole-box trk-pole-right">
                  <span className="pole-tag">CÜMLEDEKİ SONUÇ</span>
                  <div className="pole-term term-intact">YAN ANLAM</div>
                  <p className="pole-sub">&ldquo;Çantanın gözü&rdquo;</p>
                </div>
              </div>

              <p className="trk-bond-phase-note">
                <strong>Neden Yan Anlam?</strong> Çantanın bölmesi ile yüzdeki göz arasındaki şekil ve çukur benzerliği bağı canlıdır.
              </p>
            </div>

            {/* Phase 2: Mecaz Anlam (Gözümden Düştü - Bağ Koptu) */}
            <div ref={phase2Ref} className="trk-bond-phase trk-phase-severed">
              <div className="trk-bond-stage-layout">
                {/* Left Pole */}
                <div className="trk-pole-box">
                  <span className="pole-tag">KÖK ANLAM</span>
                  <div className="pole-term">GERÇEK</div>
                  <p className="pole-sub">GÖZ (Görme Organı)</p>
                </div>

                {/* Middle Chord: Broken and split line */}
                <div className="trk-chord-zone">
                  <div className="trk-chord-draw-wrapper trk-broken-wrapper">
                    <div ref={lineBrokenLeftRef} className="trk-chord-line-broken-left" />
                    <span ref={brokenXRef} className="trk-severance-x">╳</span>
                    <div ref={lineBrokenRightRef} className="trk-chord-line-broken-right" />
                  </div>
                  <span ref={badgeSeveredRef} className="chord-badge badge-accent">
                    BAĞ KOPTU ╳
                  </span>
                </div>

                {/* Right Pole */}
                <div className="trk-pole-box trk-pole-right">
                  <span className="pole-tag">CÜMLEDEKİ SONUÇ</span>
                  <div className="pole-term term-severed">MECAZ ANLAM</div>
                  <p className="pole-sub">&ldquo;Gözümden düştü&rdquo;</p>
                </div>
              </div>

              <p className="trk-bond-phase-note">
                <strong>Neden Mecaz Anlam?</strong> Fiziksel görme eylemi tamamen silinmiş; &apos;değerini ve sevgisini yitirmek&apos; soyut anlamına dönüşmüştür.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
