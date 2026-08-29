"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene04ImpliedMeaning() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);

  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const quoteRef = useRef<HTMLQuoteElement>(null);
  const particleDeRef = useRef<HTMLSpanElement>(null);
  const particleMiRef = useRef<HTMLSpanElement>(null);

  const directColRef = useRef<HTMLDivElement>(null);
  const impliedColRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
      // 1. Entrance animation (Mask / text reveal focus)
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
        { opacity: 0, scale: 0.95 },
        { opacity: 1, scale: 1, ease: "power2.out" }
      );

      entranceTl.fromTo(
        headingRef.current,
        { opacity: 0, y: 35 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.1
      );

      entranceTl.fromTo(
        quoteRef.current,
        { opacity: 0, y: 25 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.18
      );

      // 2. Main Pinned Scrubbed Breakdown Timeline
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
      gsap.set(particleDeRef.current, { color: "#f8fafc" });
      gsap.set(particleMiRef.current, { color: "#f8fafc" });
      gsap.set(directColRef.current, { opacity: 0, y: 20 });
      gsap.set(impliedColRef.current, { opacity: 0, y: 20 });

      // 0.00 -> 0.35 : Highlight particles
      tl.to([particleDeRef.current, particleMiRef.current], {
        color: "#38bdf8",
        fontWeight: 800,
        textDecoration: "underline",
        textDecorationColor: "rgba(56, 189, 248, 0.6)",
        ease: "power2.out",
        duration: 0.25,
      }, 0.1);

      // 0.35 -> 0.65 : Reveal Direct Meaning
      tl.to(directColRef.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.25,
      }, 0.3);

      // 0.65 -> 0.95 : Reveal Implied (Örtülü) Meaning
      tl.to(impliedColRef.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.25,
      }, 0.6);
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-04"
      ref={containerRef}
      className="trk02-pinned-section trk02-implied-pinned"
      aria-label="Örtülü (Dolaylı) Anlam"
    >
      <div ref={stickyRef} className="trk02-sticky-viewport">
        <div className="trk02-container trk02-implied-layout">
          {/* Eyebrow */}
          <div ref={eyebrowRef} className="trk02-eyebrow">
            <span>04 · ÖRTÜLÜ (DOLAYLI) ANLAM</span>
          </div>

          <h2 ref={headingRef} className="trk02-section-heading">
            Söylenmeyen ama sezdirilen ileti.
          </h2>

          <div className="trk02-implied-stage">
            {/* The Quote with interactive highlight particles */}
            <blockquote ref={quoteRef} className="trk02-implied-quote">
              &ldquo;Bugün <span ref={particleDeRef}>de</span> <span ref={particleMiRef}>mi</span> geç kaldın?&rdquo;
            </blockquote>

            {/* Clean Editorial Breakdown Grid (Directly on canvas) */}
            <div className="trk02-implied-breakdown">
              {/* Direct Meaning */}
              <div ref={directColRef} className="trk02-breakdown-col">
                <span className="trk02-col-label">AÇIKÇA SÖYLENEN İLETİ</span>
                <div className="trk02-col-text">
                  Kişi bugün geç kalmıştır.
                </div>
              </div>

              {/* Implied Meaning */}
              <div ref={impliedColRef} className="trk02-breakdown-col">
                <span className="trk02-col-label" style={{ color: "var(--trk02-accent)" }}>
                  ÖRTÜLÜ / SEZDİRİLEN İLETİ
                </span>
                <div className="trk02-col-text trk02-accent-text">
                  Kişi daha önce de en az bir kez geç kalmıştır; bu ilk geç kalış değildir.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
