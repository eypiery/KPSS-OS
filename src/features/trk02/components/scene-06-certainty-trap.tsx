"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene06CertaintyTrap() {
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
      // 1. Entrance timeline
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

      // 2. Main Pinned Scrubbed Morphing Timeline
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

      // 0.00 -> 0.35 : Reveal Verdict 1 (Kesin Yargı)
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

      // 0.55 -> 0.85 : Reveal Verdict 2 (Olasılık / Kesin Değil)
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
      className="trk02-pinned-section trk02-certainty-pinned"
      aria-label="Kesin Yargı ve Olasılık Ayrımı"
    >
      <div ref={stickyRef} className="trk02-sticky-viewport">
        <div className="trk02-container trk02-cert-layout">
          {/* Eyebrow */}
          <div ref={eyebrowRef} className="trk02-eyebrow">
            <span>06 · KESİN YARGI REFLEKSİ</span>
          </div>

          {/* Master Question */}
          <h2 ref={questionRef} className="trk02-huge-question">
            Cümleden kesinlikle <span className="trk02-accent-text">çıkarılabilir mi?</span>
          </h2>

          <p ref={ledeRef} className="trk02-lede">
            ÖSYM sınavlarında en çok soru getiren refleks: Kuşkusuz açık bilgi <strong>Kesin Yargı</strong>, tahmin ve sezgi içeren ifadeler <strong>Olasılık</strong>tır.
          </p>

          {/* Scrubbed Stage */}
          <div ref={stageBoxRef} className="trk02-cert-stage">
            {/* Phase 1: Kesin Yargı */}
            <div ref={phase1Ref} className="trk02-cert-phase">
              <blockquote className="trk02-cert-quote">
                &ldquo;Sınavı kazandı.&rdquo;
              </blockquote>

              <div ref={verdict1Ref} className="trk02-cert-verdict-line">
                <span className="trk02-cert-answer">
                  <strong>KESİN BİLGİ:</strong> Cümlede hiçbir kuşkuya, tahmine veya ihtimale yer bırakmayan açık yargı.
                </span>
                <span className="trk02-cert-badge kesin">
                  KESİN YARGI
                </span>
              </div>
            </div>

            {/* Phase 2: Olasılık (Kesin Değil) */}
            <div ref={phase2Ref} className="trk02-cert-phase">
              <blockquote className="trk02-cert-quote trk02-accent-warm">
                &ldquo;Sınavı kazanmış olmalı.&rdquo;
              </blockquote>

              <div ref={verdict2Ref} className="trk02-cert-verdict-line">
                <span className="trk02-cert-answer">
                  <strong>OLASILIK / TAHMİN:</strong> &ldquo;-malı&rdquo; eki cümleyi ihtimale çevirir; kesin bir sonuç çıkarılamaz.
                </span>
                <span className="trk02-cert-badge olasilik">
                  KESİN DEĞİL (OLASILIK)
                </span>
              </div>
            </div>
          </div>

          {/* Sınav Refleks Kuralı */}
          <div className="trk02-cert-reflex-law">
            <strong>ÖSYM Kesinlik Kuralı:</strong> <em>“-meli/-malı, olabilir, sanırım, galiba, zannedersem”</em> gibi ifadeler cümleyi olasılığa dönüştürür.
            &ldquo;Cümleden kesin olarak çıkarılır&rdquo; sorularında yalnızca açıkça söylenen bilgi kabul edilir; sezgi veya yorum kabul edilmez.
          </div>
        </div>
      </div>
    </section>
  );
}
