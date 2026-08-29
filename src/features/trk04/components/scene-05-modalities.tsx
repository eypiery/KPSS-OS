"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene05Modalities() {
  const containerRef = useRef<HTMLDivElement>(null);
  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const ledeRef = useRef<HTMLParagraphElement>(null);
  const streamRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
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
        headingRef.current,
        { opacity: 0, y: 35 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.1
      );

      entranceTl.fromTo(
        ledeRef.current,
        { opacity: 0, y: 20 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.18
      );

      entranceTl.fromTo(
        streamRef.current,
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.24
      );

      entranceTl.fromTo(
        noteRef.current,
        { opacity: 0, y: 20 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.3
      );
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-05"
      ref={containerRef}
      className="trk04-scene"
      aria-label="Kesinlikle Doğru, Olabilir ve Kesinlikle Yanlış Ayrımı"
    >
      <div className="trk04-container">
        {/* Eyebrow */}
        <div ref={eyebrowRef} className="trk04-eyebrow">
          <span>05 · SORU KÖKÜ MATRİSİ</span>
        </div>

        {/* Section Heading */}
        <h2 ref={headingRef} className="trk04-section-heading">
          Kesinlikle doğru mu, <span className="trk04-accent-indigo">sadece bir ihtimal mi?</span>
        </h2>

        <p ref={ledeRef} className="trk04-lede">
          ÖSYM sözel mantık sorularında en çok puan kaybettiren tuzak, &ldquo;olabilir&rdquo; sorusu ile &ldquo;kesinlikle doğrudur&rdquo; sorusunu aynı görmektedir.
        </p>

        {/* 3 Modalities Stream on Canvas */}
        <div ref={streamRef} className="trk04-modalities-stream">
          {/* Modality 1: Kesinlikle Doğru */}
          <div className="trk04-modality-col">
            <span className="trk04-modality-badge kesin">TÜM SENARYOLARDA GEÇERLİ</span>
            <div className="trk04-modality-title trk04-accent-emerald">Kesinlikle Doğrudur</div>
            <p className="trk04-modality-desc">
              Kurallara uyan <strong>bütün olası dizilimlerde</strong> istisnasız gerçekleşen durumdur. Tek bir karşı ihtimal dahi varsa o şık kesin doğru olamaz.
            </p>
          </div>

          {/* Modality 2: Olabilir */}
          <div className="trk04-modality-col">
            <span className="trk04-modality-badge olabilir">EN AZ BİR SENARYODA GEÇERLİ</span>
            <div className="trk04-modality-title trk04-accent-amber">Olabilir (İhtimal)</div>
            <p className="trk04-modality-desc">
              Tüm dizilimlerde değil, <strong>en az bir geçerli tabloda</strong> mümkün olan durumdur. Kurallarla çelişmediği sürece doğru kabul edilir.
            </p>
          </div>

          {/* Modality 3: Kesinlikle Yanlış */}
          <div className="trk04-modality-col">
            <span className="trk04-modality-badge yanlis">HİÇBİR SENARYODA İMKÂNSIZ</span>
            <div className="trk04-modality-title trk04-accent-rose">Kesinlikle Yanlıştır</div>
            <p className="trk04-modality-desc">
              Hiçbir olası dizilimde gerçekleşmesi mümkün olmayan, <strong>öncüllerle doğrudan çelişen</strong> imkânsız durumdur.
            </p>
          </div>
        </div>

        {/* Bottom Law Note */}
        <div ref={noteRef} className="trk04-intruder-bridge-note mt-8">
          <strong className="trk04-accent-indigo">Kritik Sınav Refleksi:</strong> Soru &ldquo;kesinlikle doğrudur&rdquo; diyorsa, şıkkı çürüten tek bir alternatif senaryo bulmak o şıkkı doğrudan eletir.
          Tüm ihtimaller taranmadan &ldquo;kesin&rdquo; kararı verilmez.
        </div>
      </div>
    </section>
  );
}
