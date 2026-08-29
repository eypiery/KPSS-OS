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
  const dissectionStageRef = useRef<HTMLDivElement>(null);

  const s1Ref = useRef<HTMLSpanElement>(null);
  const s2Ref = useRef<HTMLSpanElement>(null);
  const s3Ref = useRef<HTMLSpanElement>(null);
  const s4Ref = useRef<HTMLSpanElement>(null);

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

      gsap.set(dissectionStageRef.current, { opacity: 0, y: 35, pointerEvents: "none" });
      gsap.set([s1Ref.current, s2Ref.current, s4Ref.current], { opacity: 1 });
      gsap.set(s3Ref.current, { color: "var(--trk03-text)" });
      gsap.set(verdictRef.current, { opacity: 0, y: 15 });

      // 0.00 -> 0.25 : Reveal Line 2 ("Tek bir ana düşüncenin hareketidir.")
      tl.to(line2Ref.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.25,
      }, 0.1);

      // 0.25 -> 0.50 : Fade out intro thesis, slide in the real paragraph
      tl.to(introTitleRef.current, {
        opacity: 0,
        y: -35,
        ease: "power2.in",
        duration: 0.2,
      }, 0.35);

      tl.to(dissectionStageRef.current, {
        opacity: 1,
        y: 0,
        pointerEvents: "auto",
        ease: "power2.out",
        duration: 0.22,
      }, 0.44);

      // 0.50 -> 0.85 : De-emphasize supporting sentences & illuminate core thesis
      tl.to([s1Ref.current, s2Ref.current, s4Ref.current], {
        opacity: 0.22,
        duration: 0.28,
        ease: "power2.out",
      }, 0.56);

      tl.to(s3Ref.current, {
        color: "#e2b170",
        fontWeight: 600,
        duration: 0.28,
        ease: "power2.out",
      }, 0.56);

      // 0.85 -> 1.00 : Reveal bottom takeaway verdict
      tl.to(verdictRef.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.15,
      }, 0.88);
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-01"
      ref={containerRef}
      className="trk03-pinned-section trk03-hero-pinned"
      aria-label="Giriş: Düşüncenin Omurgası"
    >
      <div ref={stickyRef} className="trk03-sticky-viewport">
        <div className="trk03-container trk03-hero-stage">
          {/* Top Fixed Eyebrow */}
          <div className="trk03-eyebrow-bar">
            <span className="trk03-eyebrow">01 · TEMEL İLKE</span>
          </div>

          {/* Main Stage Viewport situated cleanly below eyebrow */}
          <div className="trk03-hero-content-viewport">
            {/* Phase A: Master Thesis Reveal */}
            <div ref={introTitleRef} className="trk03-hero-intro-title">
              <h1 className="trk03-display-title">
                <span ref={line1Ref}>Bir paragraf cümleler yığını değildir.</span>
                <span ref={line2Ref} className="trk03-accent-gold">Tek bir ana düşüncenin hareketidir.</span>
              </h1>
            </div>

            {/* Phase B: Real Paragraph Dissection */}
            <div ref={dissectionStageRef} className="trk03-hero-dissection-stage">
              <div className="trk03-reading-measure">
                <p className="trk03-dissection-paragraph">
                  <span ref={s1Ref} className="trk03-sentence-span">
                    İnsan zihni, karşılaştığı her yeni bilgiyi eski deneyimlerinin süzgecinden geçirerek anlamlandırır.{" "}
                  </span>
                  <span ref={s2Ref} className="trk03-sentence-span">
                    Gözlemlediğimiz olaylar, okuduğumuz metinler ve duyduğumuz sözler hafızamızın derinliklerinde birikir.{" "}
                  </span>
                  <span ref={s3Ref} className="trk03-sentence-span">
                    Asıl öğrenme ise bilgiyi ezberlemek değil, bu birikimi yeni sorunları çözmede yaratıcı biçimde kullanabilmektir.{" "}
                  </span>
                  <span ref={s4Ref} className="trk03-sentence-span">
                    Dolayısıyla eğitim, zihni doldurmaktan ziyade onu işletme sanatıdır.
                  </span>
                </p>
              </div>

              {/* Takeaway Verdict */}
              <div ref={verdictRef} className="trk03-hero-verdict">
                <span className="trk03-verdict-pill">
                  Ana düşünce, destekleyici ayrıntıların arasından süzülen temel iletidir.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
