"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene02GozShift() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);

  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const anchorColRef = useRef<HTMLDivElement>(null);

  const stage1Ref = useRef<HTMLDivElement>(null);
  const stage2Ref = useRef<HTMLDivElement>(null);
  const stage3Ref = useRef<HTMLDivElement>(null);

  const indicator1Ref = useRef<HTMLSpanElement>(null);
  const indicator2Ref = useRef<HTMLSpanElement>(null);
  const indicator3Ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
      // 1. Entrance timeline when arriving from Scene 01
      const entranceTl = gsap.timeline({
        scrollTrigger: {
          trigger: containerRef.current,
          start: "top 85%",
          end: "top 40%",
          scrub: 0.5,
        },
      });

      entranceTl.fromTo(
        eyebrowRef.current,
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, ease: "power2.out" }
      );

      entranceTl.fromTo(
        headingRef.current,
        { opacity: 0, y: 40 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.1
      );

      entranceTl.fromTo(
        anchorColRef.current,
        { opacity: 0, x: -50 },
        { opacity: 1, x: 0, ease: "power2.out" },
        0.2
      );

      // 2. Main Pinned Scrubbed Morph Timeline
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

      // Initial layout: Stage 1 active, others hidden
      gsap.set(stage1Ref.current, { opacity: 1, y: 0, scale: 1, pointerEvents: "auto" });
      gsap.set(stage2Ref.current, { opacity: 0, y: 35, scale: 0.96, pointerEvents: "none" });
      gsap.set(stage3Ref.current, { opacity: 0, y: 35, scale: 0.96, pointerEvents: "none" });

      gsap.set(indicator1Ref.current, { color: "#e29d52", fontWeight: 700 });
      gsap.set(indicator2Ref.current, { color: "#475569", fontWeight: 500 });
      gsap.set(indicator3Ref.current, { color: "#475569", fontWeight: 500 });

      // 0.00 -> 0.33: Stage 1 active
      // 0.33 -> 0.50: Transition Stage 1 -> Stage 2 (YAN ANLAM)
      tl.to(stage1Ref.current, {
        opacity: 0,
        y: -35,
        scale: 0.96,
        pointerEvents: "none",
        ease: "power2.inOut",
        duration: 0.18,
      }, 0.28);

      tl.to(indicator1Ref.current, {
        color: "#475569",
        fontWeight: 500,
        duration: 0.1,
      }, 0.28);

      tl.to(stage2Ref.current, {
        opacity: 1,
        y: 0,
        scale: 1,
        pointerEvents: "auto",
        ease: "power2.out",
        duration: 0.2,
      }, 0.38);

      tl.to(indicator2Ref.current, {
        color: "#e29d52",
        fontWeight: 700,
        duration: 0.1,
      }, 0.38);

      // 0.50 -> 0.66: Stage 2 holds
      // 0.66 -> 0.85: Transition Stage 2 -> Stage 3 (MECAZ ANLAM)
      tl.to(stage2Ref.current, {
        opacity: 0,
        y: -35,
        scale: 0.96,
        pointerEvents: "none",
        ease: "power2.inOut",
        duration: 0.18,
      }, 0.64);

      tl.to(indicator2Ref.current, {
        color: "#475569",
        fontWeight: 500,
        duration: 0.1,
      }, 0.64);

      tl.to(stage3Ref.current, {
        opacity: 1,
        y: 0,
        scale: 1,
        pointerEvents: "auto",
        ease: "power2.out",
        duration: 0.2,
      }, 0.74);

      tl.to(indicator3Ref.current, {
        color: "#e29d52",
        fontWeight: 700,
        duration: 0.1,
      }, 0.74);
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-02"
      ref={containerRef}
      className="trk-scroll-pinned-section trk-goz-scrub-container"
      aria-label="GÖZ Sözcüğünün Dönüşümü"
    >
      <div ref={stickyRef} className="trk-sticky-viewport">
        <div className="trk-container trk-goz-layout">
          {/* Eyebrow with Entrance Animation */}
          <div ref={eyebrowRef} className="trk-eyebrow">
            <span>02 · CANLI BAĞLAM DÖNÜŞÜMÜ</span>
          </div>

          {/* Section Heading with Entrance Animation */}
          <h2 ref={headingRef} className="trk-section-heading">
            GÖZ: Üç farklı bağlam, üç farklı anlam.
          </h2>

          {/* Scrubbed Stage: Left Sticky Word & Indicators, Right Morphing Sentences */}
          <div className="trk-goz-scrub-stage">
            {/* Left Anchor Pillar with Entrance Animation */}
            <div ref={anchorColRef} className="trk-goz-anchor-col">
              <div className="trk-goz-big-word">GÖZ</div>
              <div className="trk-goz-step-indicators" aria-hidden="true">
                <span ref={indicator1Ref} className="trk-goz-ind-item">01 · GERÇEK</span>
                <span className="trk-goz-ind-dot">→</span>
                <span ref={indicator2Ref} className="trk-goz-ind-item">02 · YAN</span>
                <span className="trk-goz-ind-dot">→</span>
                <span ref={indicator3Ref} className="trk-goz-ind-item">03 · MECAZ</span>
              </div>
            </div>

            {/* Right Morphing Stage with overlapping layers */}
            <div className="trk-goz-layers-zone">
              {/* Layer 1: Gerçek Anlam */}
              <div ref={stage1Ref} className="trk-goz-layer trk-layer-1">
                <div className="trk-layer-meta">
                  <span className="trk-type-badge">01 · GERÇEK ANLAM</span>
                  <span className="trk-type-note">İlk Sözlük Anlamı (Görme Organı)</span>
                </div>
                <blockquote className="trk-goz-sentence">
                  &ldquo;<span className="trk-anchor-highlight">Gözleri</span> ışıl ışıl parlıyordu.&rdquo;
                </blockquote>
                <p className="trk-layer-desc">
                  Sözcüğün söylendiğinde akla gelen ilk, somut organ anlamıdır.
                </p>
              </div>

              {/* Layer 2: Yan Anlam */}
              <div ref={stage2Ref} className="trk-goz-layer trk-layer-2">
                <div className="trk-layer-meta">
                  <span className="trk-type-badge">02 · YAN ANLAM</span>
                  <span className="trk-type-note">Şekil / Delik Benzerliği (Bağ Sürüyor)</span>
                </div>
                <blockquote className="trk-goz-sentence">
                  &ldquo;İğnenin <span className="trk-anchor-highlight">gözünden</span> ipliği geçirdi.&rdquo;
                </blockquote>
                <p className="trk-layer-desc">
                  Temel anlamla delik ve şekil benzerliği bağı canlıdır, kopmamıştır.
                </p>
              </div>

              {/* Layer 3: Mecaz Anlam */}
              <div ref={stage3Ref} className="trk-goz-layer trk-layer-3">
                <div className="trk-layer-meta">
                  <span className="trk-type-badge trk-badge-accent">03 · MECAZ ANLAM</span>
                  <span className="trk-type-note">Tam Anlamsal Kopuş (Bağ Koptu)</span>
                </div>
                <blockquote className="trk-goz-sentence trk-accent-text">
                  &ldquo;Yaptığı bu hareketle <span className="trk-anchor-highlight">gözden düştü</span>.&rdquo;
                </blockquote>
                <p className="trk-layer-desc">
                  Fiziksel organla hiçbir bağı kalmamış; &apos;değerini ve sevgisini yitirmek&apos; soyut anlamını kazanmıştır.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
