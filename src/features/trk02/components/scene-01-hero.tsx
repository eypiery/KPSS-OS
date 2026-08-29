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
  const lensStageRef = useRef<HTMLDivElement>(null);

  const segmentTimeRef = useRef<HTMLSpanElement>(null);
  const segmentActionRef = useRef<HTMLSpanElement>(null);

  const blockTimeRef = useRef<HTMLDivElement>(null);
  const blockActionRef = useRef<HTMLDivElement>(null);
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

      gsap.set(lensStageRef.current, { opacity: 0, y: 35, pointerEvents: "none" });
      gsap.set(blockTimeRef.current, { opacity: 0, y: 20 });
      gsap.set(blockActionRef.current, { opacity: 0, y: 20 });
      gsap.set(verdictRef.current, { opacity: 0, y: 15 });

      // 0.00 -> 0.25 : Reveal Line 2 ("İletiyi çözmek gerekir.")
      tl.to(line2Ref.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.25,
      }, 0.1);

      // 0.25 -> 0.50 : Fade out intro thesis, slide in Sentence Lens
      tl.to(introTitleRef.current, {
        opacity: 0,
        y: -35,
        ease: "power2.in",
        duration: 0.2,
      }, 0.38);

      tl.to(lensStageRef.current, {
        opacity: 1,
        y: 0,
        pointerEvents: "auto",
        ease: "power2.out",
        duration: 0.22,
      }, 0.45);

      // 0.50 -> 0.75 : Dissect Part 1 (Zaman İletisi)
      tl.to(segmentTimeRef.current, {
        color: "#38bdf8",
        duration: 0.15,
      }, 0.55);

      tl.to(blockTimeRef.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.18,
      }, 0.58);

      // 0.75 -> 0.90 : Dissect Part 2 (Yargı / Eylem)
      tl.to(segmentActionRef.current, {
        color: "#60a5fa",
        duration: 0.15,
      }, 0.74);

      tl.to(blockActionRef.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.18,
      }, 0.77);

      // 0.90 -> 1.00 : Reveal bottom takeaway verdict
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
      className="trk02-pinned-section trk02-hero-pinned"
      aria-label="Giriş: Cümleyi Çözümlemek"
    >
      <div ref={stickyRef} className="trk02-sticky-viewport">
        <div className="trk02-container trk02-hero-stage">
          {/* Top Fixed Eyebrow */}
          <div className="trk02-eyebrow-bar">
            <span className="trk02-eyebrow">01 · TEMEL İLKE</span>
          </div>

          {/* Main Stage Viewport situated cleanly below eyebrow */}
          <div className="trk02-hero-content-viewport">
            {/* Phase A: Master Thesis Reveal */}
            <div ref={introTitleRef} className="trk02-hero-intro-title">
              <h1 className="trk02-display-title">
                <span ref={line1Ref} className="trk02-hero-line">Cümleyi okumak yetmez.</span>
                <span ref={line2Ref} className="trk02-hero-line trk02-accent-text">İletiyi çözmek gerekir.</span>
              </h1>
            </div>

            {/* Phase B: Sentence Lens Dissection */}
            <div ref={lensStageRef} className="trk02-hero-lens-stage">
              <div className="trk02-lens-wrapper">
                {/* Anchor Sentence */}
                <div className="trk02-lens-anchor-sentence">
                  &ldquo;<span ref={segmentTimeRef} className="trk02-sentence-segment">Güneş doğarken</span>{" "}
                  <span ref={segmentActionRef} className="trk02-sentence-segment">yola çıktılar</span>.&rdquo;
                </div>

                {/* Clean Canvas Dissection Blocks (No artificial card borders) */}
                <div className="trk02-lens-layers-grid">
                  <div ref={blockTimeRef} className="trk02-lens-layer-block">
                    <span className="trk02-layer-tag">ZAMAN VE BAĞLAM İLETİSİ</span>
                    <div className="trk02-layer-title">&ldquo;Güneş doğarken&rdquo;</div>
                    <p className="trk02-layer-desc">
                      Eylemin gerçekleştiği anı belirten zaman belirteci; sabahın ilk ışıkları.
                    </p>
                  </div>

                  <div ref={blockActionRef} className="trk02-lens-layer-block">
                    <span className="trk02-layer-tag" style={{ color: "var(--trk02-cobalt)" }}>
                      YARGI VE EYLEM
                    </span>
                    <div className="trk02-layer-title">&ldquo;yola çıktılar&rdquo;</div>
                    <p className="trk02-layer-desc">
                      Kesin olarak tamamlanmış, kuşkuya yer bırakmayan ana çekimli eylem.
                    </p>
                  </div>
                </div>
              </div>

              {/* Takeaway Verdict */}
              <div ref={verdictRef} className="trk02-hero-verdict">
                <span className="trk02-verdict-pill">
                  Cümle sözcüklerin rastgele toplamı değildir; bilgi, niyet ve anlamsal ilişki taşır.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
