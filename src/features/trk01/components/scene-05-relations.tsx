"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene05Relations() {
  const containerRef = useRef<HTMLDivElement>(null);
  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const pair1LeftRef = useRef<HTMLSpanElement>(null);
  const pair1RightRef = useRef<HTMLSpanElement>(null);
  const pair1SymRef = useRef<HTMLSpanElement>(null);

  const circumflexRef = useRef<HTMLSpanElement>(null);
  const trapWarningRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
      // Header entrance animation
      const headerTl = gsap.timeline({
        scrollTrigger: {
          trigger: containerRef.current,
          start: "top 85%",
          end: "top 55%",
          scrub: 0.5,
        },
      });

      headerTl.fromTo(
        eyebrowRef.current,
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, ease: "power2.out" }
      );

      headerTl.fromTo(
        headingRef.current,
        { opacity: 0, y: 40 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.1
      );

      // Pair 1 convergence: siyah and kara move towards center as user scrolls
      gsap.fromTo(
        pair1LeftRef.current,
        { x: -40, opacity: 0.4 },
        {
          x: 0,
          opacity: 1,
          ease: "power2.out",
          scrollTrigger: {
            trigger: pair1LeftRef.current,
            start: "top 85%",
            end: "top 55%",
            scrub: 0.5,
          },
        }
      );

      gsap.fromTo(
        pair1RightRef.current,
        { x: 40, opacity: 0.4 },
        {
          x: 0,
          opacity: 1,
          ease: "power2.out",
          scrollTrigger: {
            trigger: pair1RightRef.current,
            start: "top 85%",
            end: "top 55%",
            scrub: 0.5,
          },
        }
      );

      gsap.fromTo(
        pair1SymRef.current,
        { scale: 0.5, opacity: 0 },
        {
          scale: 1,
          opacity: 1,
          ease: "back.out(1.7)",
          scrollTrigger: {
            trigger: pair1SymRef.current,
            start: "top 80%",
            end: "top 55%",
            scrub: 0.5,
          },
        }
      );

      // Sesteşlik Tuzağı: Hat (^) reveal on kâr
      gsap.fromTo(
        circumflexRef.current,
        { y: -20, opacity: 0, scale: 1.8 },
        {
          y: 0,
          opacity: 1,
          scale: 1,
          color: "#fb7185",
          ease: "power3.out",
          scrollTrigger: {
            trigger: circumflexRef.current,
            start: "top 80%",
            end: "top 50%",
            scrub: 0.6,
          },
        }
      );

      gsap.fromTo(
        trapWarningRef.current,
        { opacity: 0.2, y: 20 },
        {
          opacity: 1,
          y: 0,
          ease: "power2.out",
          scrollTrigger: {
            trigger: trapWarningRef.current,
            start: "top 85%",
            end: "top 60%",
            scrub: 0.5,
          },
        }
      );
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-05"
      ref={containerRef}
      className="trk-scene trk-relations-scene"
      aria-label="Kelimeler Arası İlişkiler"
    >
      <div className="trk-container">
        {/* Eyebrow with Entrance Animation */}
        <div ref={eyebrowRef} className="trk-eyebrow">
          <span>05 · SÖZCÜKLER ARASI İLİŞKİLER</span>
        </div>

        {/* Section Heading with Entrance Animation */}
        <h2 ref={headingRef} className="trk-section-heading">
          Sözcüklerin birbirine bakışı.
        </h2>

        {/* Large Typographic Relationships Stream with scrubbed convergence */}
        <div className="trk-relations-stream">
          {/* Pair 1: Eş Anlam (Scrubbed convergence) */}
          <div className="trk-relation-row">
            <div className="row-meta">
              <span className="row-badge">EŞ ANLAM</span>
              <span className="row-desc">Yazılış farklı, karşılanan kavram aynı</span>
            </div>
            <div className="row-typography">
              <span ref={pair1LeftRef} className="word word-converge-left">siyah</span>
              <span ref={pair1SymRef} className="symbol">↔</span>
              <span ref={pair1RightRef} className="word word-converge-right">kara</span>
            </div>
            <div className="row-subtext">
              Sözcük ↔ Kelime · Cevap ↔ Yanıt · Ak ↔ Beyaz
            </div>
          </div>

          {/* Pair 2: Zıt Anlam */}
          <div className="trk-relation-row">
            <div className="row-meta">
              <span className="row-badge">ZIT ANLAM</span>
              <span className="row-desc">Karşıt kavramlar</span>
            </div>
            <div className="row-typography">
              <span className="word">iyi</span>
              <span className="symbol">≠</span>
              <span className="word">kötü</span>
            </div>
            <div className="row-subtext">
              Ağır ≠ Hafif · Sıcak ≠ Soğuk · <em>(Unutma: Bir sözcüğün olumsuzu zıttı değildir!)</em>
            </div>
          </div>

          {/* Pair 3: Sesteşlik & Düzeltme İşareti (^) Tuzağı */}
          <div className="trk-relation-row trk-row-focus">
            <div className="row-meta">
              <span className="row-badge trk-badge-warn">SESTEŞLİK TUZAĞI</span>
              <span className="row-desc">Düzeltme işareti (^) sesteşliği bozar</span>
            </div>
            <div className="row-typography trk-accent-text">
              <span className="word">kar</span>
              <span className="symbol">≠</span>
              <span className="word trk-hatted-word">
                k<span ref={circumflexRef} className="trk-hat-char">â</span>r
              </span>
            </div>
            <div ref={trapWarningRef} className="row-subtext trk-warn-text">
              <strong>ÖSYM Sınav Tuzağı:</strong> &ldquo;kar&rdquo; (yağış) ile &ldquo;kâr&rdquo; (kazanç) sesteş <strong>değildir</strong>.
              Aynı şekilde <em>hala ≠ hâlâ</em> ve <em>alem ≠ âlem</em> çiftleri sesteş kabul edilmez.
            </div>
          </div>

          {/* Pair 4: Yakın Anlam */}
          <div className="trk-relation-row">
            <div className="row-meta">
              <span className="row-badge">YAKIN ANLAM</span>
              <span className="row-desc">İnce nüans farkı</span>
            </div>
            <div className="row-typography">
              <span className="word">istemek</span>
              <span className="symbol">≈</span>
              <span className="word">dilemek</span>
            </div>
            <div className="row-subtext">
              Basmak ≈ Çiğnemek · Eş ≈ Dost · Birbirinin yerine her cümlede geçemez.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
