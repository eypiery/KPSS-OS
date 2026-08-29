"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene02Objectivity() {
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
      // 1. Distinctive Dual Focus Entrance Animation (Split Balance)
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
        { opacity: 0, letterSpacing: "0.4em" },
        { opacity: 1, letterSpacing: "0.2em", ease: "power2.out" }
      );

      entranceTl.fromTo(
        questionRef.current,
        { opacity: 0, scale: 0.97, y: 25 },
        { opacity: 1, scale: 1, y: 0, ease: "power2.out" },
        0.1
      );

      entranceTl.fromTo(
        ledeRef.current,
        { opacity: 0, y: 15 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.18
      );

      entranceTl.fromTo(
        stageBoxRef.current,
        { opacity: 0, y: 25 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.22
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
      gsap.set(verdict1Ref.current, { opacity: 0, y: 20 });

      gsap.set(phase2Ref.current, { opacity: 0, y: 35, pointerEvents: "none" });
      gsap.set(verdict2Ref.current, { opacity: 0, y: 20 });

      // 0.00 -> 0.35 : Reveal Verdict 1 (Nesnel)
      tl.to(verdict1Ref.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.3,
      }, 0.1);

      // 0.35 -> 0.55 : Transition from Phase 1 to Phase 2
      tl.to(phase1Ref.current, {
        opacity: 0,
        y: -35,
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

      // 0.55 -> 0.85 : Reveal Verdict 2 (Öznel)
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
      id="scene-02"
      ref={containerRef}
      className="trk02-pinned-section trk02-obj-pinned"
      aria-label="Nesnel ve Öznel Yargı Ayrımı"
    >
      <div ref={stickyRef} className="trk02-sticky-viewport">
        <div className="trk02-container trk02-obj-layout">
          {/* Eyebrow */}
          <div ref={eyebrowRef} className="trk02-eyebrow">
            <span>02 · KANITLANABİLİRLİK ÖLÇÜTÜ</span>
          </div>

          {/* Master Question */}
          <h2 ref={questionRef} className="trk02-huge-question">
            Herkesçe <span className="trk02-accent-text">doğrulanabilir mi?</span>
          </h2>

          <p ref={ledeRef} className="trk02-lede">
            Bir yargının nesnel mi öznel mi olduğunu belirleyen tek bir ölçüt vardır: <strong>Kanıtlanabilirlik</strong>.
          </p>

          {/* Scrubbed Stage */}
          <div ref={stageBoxRef} className="trk02-obj-interactive-stage">
            {/* Phase 1: Nesnel Yargı */}
            <div ref={phase1Ref} className="trk02-obj-phase">
              <blockquote className="trk02-obj-quote">
                &ldquo;Film 120 dakika sürdü.&rdquo;
              </blockquote>

              <div ref={verdict1Ref} className="trk02-obj-verdict-row">
                <span className="trk02-obj-proof">
                  <strong>Kanıt:</strong> Ölçülebilir saat kaydı. Kişisel beğeni içermez, herkesçe doğrulanabilir.
                </span>
                <span className="trk02-obj-badge nesnel">
                  NESNEL YARGI
                </span>
              </div>
            </div>

            {/* Phase 2: Öznel Yargı */}
            <div ref={phase2Ref} className="trk02-obj-phase">
              <blockquote className="trk02-obj-quote trk02-accent-warm">
                &ldquo;Film tek kelimeyle harikaydı.&rdquo;
              </blockquote>

              <div ref={verdict2Ref} className="trk02-obj-verdict-row">
                <span className="trk02-obj-proof">
                  <strong>Kanıt:</strong> Kişisel beğeni ve değer yargısı. Kanıtlanamaz, kişiden kişiye değişir.
                </span>
                <span className="trk02-obj-badge oznel">
                  ÖZNEL YARGI
                </span>
              </div>
            </div>
          </div>

          {/* Dikkat Noktası */}
          <div className="trk02-obj-trap-warning">
            <strong>Önemli KPSS Tuzağı:</strong> Sayısal veri içermesi bir cümleyi otomatik olarak nesnel yapmaz.
            <em> &ldquo;Yılın en başarılı 3 yazarından biridir&rdquo;</em> cümlesi &apos;3&apos; sayısına rağmen <strong>&apos;en başarılı&apos;</strong> değer yargısı nedeniyle özneldir.
          </div>
        </div>
      </div>
    </section>
  );
}
