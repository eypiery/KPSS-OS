"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene06IdiomProverb() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);

  const eyebrowRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const ledeRef = useRef<HTMLParagraphElement>(null);
  const stageBoxRef = useRef<HTMLDivElement>(null);

  const phase1Ref = useRef<HTMLDivElement>(null);
  const phase2Ref = useRef<HTMLDivElement>(null);

  const verdict1Ref = useRef<HTMLDivElement>(null);
  const verdict2Ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
      // 1. Entrance timeline when arriving from Scene 05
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
        { opacity: 0, y: 35, scale: 0.96 },
        { opacity: 1, y: 0, scale: 1, ease: "power2.out" },
        0.25
      );

      // 2. Main Pinned Scrubbed Question-Verdict Timeline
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
      gsap.set(phase1Ref.current, { opacity: 1, y: 0, pointerEvents: "auto" });
      gsap.set(verdict1Ref.current, { opacity: 0, y: 30 });

      gsap.set(phase2Ref.current, { opacity: 0, y: 40, pointerEvents: "none" });
      gsap.set(verdict2Ref.current, { opacity: 0, y: 30 });

      // 0.00 -> 0.35 : Reveal Verdict 1 (EVET -> ATASÖZÜ)
      tl.to(verdict1Ref.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.3,
      }, 0.1);

      // 0.35 -> 0.55 : Transition from Phase 1 to Phase 2
      tl.to(phase1Ref.current, {
        opacity: 0,
        y: -40,
        pointerEvents: "none",
        ease: "power2.in",
        duration: 0.18,
      }, 0.42);

      tl.to(phase2Ref.current, {
        opacity: 1,
        y: 0,
        pointerEvents: "auto",
        ease: "power2.out",
        duration: 0.2,
      }, 0.52);

      // 0.55 -> 0.85 : Reveal Verdict 2 (HAYIR -> DEYİM)
      tl.to(verdict2Ref.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.3,
      }, 0.62);
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-06"
      ref={containerRef}
      className="trk-scroll-pinned-section trk-proverb-scrub-container"
      aria-label="Deyim ve Atasözü Ayrımı"
    >
      <div ref={stickyRef} className="trk-sticky-viewport">
        <div className="trk-container trk-proverb-scrub-layout">
          {/* Eyebrow with Entrance Animation */}
          <div ref={eyebrowRef} className="trk-eyebrow">
            <span>06 · KALIPLAŞMIŞ SÖZLER</span>
          </div>

          {/* Master Question with Entrance Animation */}
          <h2 ref={questionRef} className="trk-huge-question">
            Öğüt <span className="trk-accent-text">veriyor mu?</span>
          </h2>

          <p ref={ledeRef} className="trk-lede">
            Bir kalıbın Deyim mi Atasözü mü olduğunu anlamak için tek bir soru yeterlidir:
            Yargı ve öğüt varsa <strong>Atasözü</strong>, anlık durum tasviri varsa <strong>Deyim</strong>.
          </p>

          {/* Scrubbed Stage with Overlapping Story Phases */}
          <div ref={stageBoxRef} className="trk-proverb-scrub-stage">
            {/* Phase 1: Damlaya damlaya göl olur -> EVET -> ATASÖZÜ */}
            <div ref={phase1Ref} className="trk-proverb-phase">
              <blockquote className="trk-proverb-quote">
                &ldquo;Damlaya damlaya göl olur.&rdquo;
              </blockquote>

              <div ref={verdict1Ref} className="trk-proverb-verdict-line">
                <span className="trk-verdict-answer">
                  <strong>EVET.</strong> Birikim yapmayı öğütler, kesin yargı ve hayat kuralı bildirir.
                </span>
                <span className="trk-verdict-badge atasozu">
                  ATASÖZÜ
                </span>
              </div>
            </div>

            {/* Phase 2: Etekleri zil çalmak -> HAYIR -> DEYİM */}
            <div ref={phase2Ref} className="trk-proverb-phase">
              <blockquote className="trk-proverb-quote trk-accent-text">
                &ldquo;Etekleri zil çalmak.&rdquo;
              </blockquote>

              <div ref={verdict2Ref} className="trk-proverb-verdict-line">
                <span className="trk-verdict-answer">
                  <strong>HAYIR.</strong> Yalnızca bir anlık sevinç durumunu anlatır; genel öğüt vermez.
                </span>
                <span className="trk-verdict-badge deyim">
                  DEYİM
                </span>
              </div>
            </div>
          </div>

          {/* Kalıplaşmışlık Demir Kuralı */}
          <div className="trk-proverb-law">
            <strong>Kalıplaşmışlık Demir Kuralı:</strong> Deyim ve atasözlerinde sözcüklerin sırası değiştirilemez;
            eş anlamlısı dahi olsa başka bir kelimeyle değiştirilemez <em>(Örn: &ldquo;Kara gün dostu&rdquo; yerine &ldquo;Siyah gün dostu&rdquo; denemez)</em>.
          </div>
        </div>
      </div>
    </section>
  );
}
