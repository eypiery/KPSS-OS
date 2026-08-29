"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene03Intruder() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);

  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const s1Ref = useRef<HTMLDivElement>(null);
  const s2Ref = useRef<HTMLDivElement>(null);
  const s3Ref = useRef<HTMLDivElement>(null);
  const s4Ref = useRef<HTMLDivElement>(null);
  const s5Ref = useRef<HTMLDivElement>(null);

  const intruderBadgeRef = useRef<HTMLSpanElement>(null);
  const bridgeNoteRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
      // 1. Entrance animation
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
        { opacity: 0, x: -25 },
        { opacity: 1, x: 0, ease: "power2.out" }
      );

      entranceTl.fromTo(
        headingRef.current,
        { opacity: 0, x: -35 },
        { opacity: 1, x: 0, ease: "power2.out" },
        0.1
      );

      // 2. Main Pinned Scrubbed Disconnection Timeline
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
      gsap.set(s4Ref.current, { x: 0, color: "var(--trk03-text)", opacity: 1 });
      gsap.set(intruderBadgeRef.current, { opacity: 0, scale: 0.8 });
      gsap.set(bridgeNoteRef.current, { opacity: 0, y: 15 });

      // 0.35 -> 0.75 : Sentence IV detaches and moves to the right
      tl.to(s4Ref.current, {
        x: 30,
        color: "#f87171",
        ease: "power2.out",
        duration: 0.3,
      }, 0.35);

      tl.to(intruderBadgeRef.current, {
        opacity: 1,
        scale: 1,
        ease: "back.out(1.5)",
        duration: 0.2,
      }, 0.5);

      // Sentences I, II, III, V highlight in sage connection
      tl.to([s1Ref.current, s2Ref.current, s3Ref.current, s5Ref.current], {
        color: "var(--trk03-text)",
        duration: 0.2,
      }, 0.55);

      // 0.75 -> 1.00 : Reveal bottom rule
      tl.to(bridgeNoteRef.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.2,
      }, 0.78);
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-03"
      ref={containerRef}
      className="trk03-pinned-section trk03-intruder-pinned"
      aria-label="Paragrafın Akışını Bozan Cümle"
    >
      <div ref={stickyRef} className="trk03-sticky-viewport">
        <div className="trk03-container trk03-intruder-layout">
          {/* Eyebrow */}
          <div ref={eyebrowRef} className="trk03-eyebrow">
            <span>03 · AKIŞI BOZAN CÜMLE</span>
          </div>

          {/* Section Heading */}
          <h2 ref={headingRef} className="trk03-section-heading">
            Düşünce hattından <span className="trk03-accent-rose">kopan cümle.</span>
          </h2>

          {/* Thought Stream List */}
          <div className="trk03-intruder-stage">
            <div className="trk03-thought-stream-list">
              {/* Sentence I */}
              <div ref={s1Ref} className="trk03-stream-sentence">
                <span className="trk03-sentence-num">(I)</span>
                <span>Edebiyat, insanı kendi iç dünyasıyla yüzleştiren en köklü aynadır.</span>
              </div>

              {/* Sentence II */}
              <div ref={s2Ref} className="trk03-stream-sentence">
                <span className="trk03-sentence-num">(II)</span>
                <span>Bir roman kahramanının hüznünde ya da sevincinde kendi kayıplarımızı buluruz.</span>
              </div>

              {/* Sentence III */}
              <div ref={s3Ref} className="trk03-stream-sentence">
                <span className="trk03-sentence-num">(III)</span>
                <span>Bu sayede başkalarının acılarına karşı derin bir empati ve duyarlık kazanırız.</span>
              </div>

              {/* Sentence IV (Intruder) */}
              <div ref={s4Ref} className="trk03-stream-sentence trk03-intruder-sentence">
                <span className="trk03-sentence-num" style={{ color: "var(--trk03-rose)" }}>(IV)</span>
                <span>
                  Matbaanın icadı, kitapların geniş halk kitlelerine hızla ulaşmasını sağlamıştır.{" "}
                  <span ref={intruderBadgeRef} className="trk03-accent-rose font-semibold text-xs ml-2">
                    [AKIŞ DIŞI — Bilgi doğru olsa bile konu dışıdır]
                  </span>
                </span>
              </div>

              {/* Sentence V */}
              <div ref={s5Ref} className="trk03-stream-sentence">
                <span className="trk03-sentence-num">(V)</span>
                <span>İşte edebiyatın bireyi olgunlaştıran ve dönüştüren asıl gücü de burada saklıdır.</span>
              </div>
            </div>

            {/* Bottom Pedagogical Law */}
            <div ref={bridgeNoteRef} className="trk03-intruder-bridge-note">
              <strong className="trk03-accent-rose">Önemli KPSS İlkesi:</strong> Akışı bozan cümle yanlış bir bilgi içermek zorunda değildir.
              Cümle kendi içinde doğru bir gerçeği anlatsa dahi, <strong>paragrafın o anki ana düşünce akışından koptuğu için</strong> akışı bozar.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
