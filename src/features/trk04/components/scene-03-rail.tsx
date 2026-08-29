"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene03Rail() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);

  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const blockCaseRef = useRef<HTMLDivElement>(null);
  const flexCaseRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);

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

      // 2. Main Pinned Scrubbed Rail Timeline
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
      gsap.set(blockCaseRef.current, { opacity: 1, y: 0 });
      gsap.set(flexCaseRef.current, { opacity: 0.3, y: 15 });
      gsap.set(noteRef.current, { opacity: 0, y: 15 });

      // 0.35 -> 0.70 : Focus shift to Flexible Case
      tl.to(blockCaseRef.current, {
        opacity: 0.4,
        duration: 0.2,
      }, 0.3);

      tl.to(flexCaseRef.current, {
        opacity: 1,
        y: 0,
        color: "var(--trk04-text)",
        duration: 0.25,
      }, 0.35);

      // 0.70 -> 1.00 : Reveal bottom rule
      tl.to(noteRef.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.2,
      }, 0.72);
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-03"
      ref={containerRef}
      className="trk04-pinned-section trk04-rail-pinned"
      aria-label="Hemen Önce ve Önce Ayrımı"
    >
      <div ref={stickyRef} className="trk04-sticky-viewport">
        <div className="trk04-container">
          {/* Eyebrow */}
          <div ref={eyebrowRef} className="trk04-eyebrow">
            <span>03 · SIRALAMA VE BLOK İLİŞKİSİ</span>
          </div>

          {/* Section Heading */}
          <h2 ref={headingRef} className="trk04-section-heading">
            &ldquo;Hemen önce&rdquo; ile sadece &ldquo;önce&rdquo; <span className="trk04-accent-indigo">farkı.</span>
          </h2>

          <div className="trk04-rail-stage">
            <div className="trk04-rail-difference-box">
              {/* Case 1: Bitişik Blok */}
              <div ref={blockCaseRef} className="trk04-rail-case">
                <span className="trk04-case-tag" style={{ color: "var(--trk04-emerald)" }}>
                  01 · BİTİŞİK BLOK (&ldquo;HEMEN ÖNCE / SONRA&rdquo;)
                </span>
                <div className="trk04-case-formula" style={{ color: "var(--trk04-emerald)" }}>
                  [ A ][ B ]
                </div>
                <p className="trk04-case-desc">
                  A ve B ayrılmaz tek bir paket gibidir. Araya hiçbir öge giremez; slotlarda daima ardışık 2 boşluk ararlar (1-2, 2-3 vb.).
                </p>
              </div>

              {/* Case 2: Esnek Sıralama */}
              <div ref={flexCaseRef} className="trk04-rail-case">
                <span className="trk04-case-tag" style={{ color: "var(--trk04-amber)" }}>
                  02 · ESNEK SIRALAMA (SADECE &ldquo;ÖNCE / SONRA&rdquo;)
                </span>
                <div className="trk04-case-formula" style={{ color: "var(--trk04-amber)" }}>
                  A ... [ ? ] ... B
                </div>
                <p className="trk04-case-desc">
                  A, B&apos;den önce bir yerlerdedir ancak bitişik olmak zorunda değildir. Araya 1, 2 veya daha fazla öge girebilir.
                </p>
              </div>
            </div>

            {/* Bottom Pedagogical Law */}
            <div ref={noteRef} className="trk04-intruder-bridge-note">
              <strong className="trk04-accent-indigo">ÖSYM Soru Refleksi:</strong> Soru kökündeki <strong>&ldquo;hemen&rdquo;</strong> kelimesi kilit kelimedir.
              &ldquo;Hemen önce&rdquo; dendiğinde iki harfi tek kutu içine al; sadece &ldquo;önce&rdquo; dendiğinde araya esneklik koy.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
