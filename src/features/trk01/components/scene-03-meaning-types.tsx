"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const TYPES = [
  {
    num: "01",
    name: "Gerçek (Temel) Anlam",
    badge: "KÖK ANLAM",
    lead: "Sözcüğün söylendiğinde akla gelen ilk, sözlükteki 1. sıradaki asıl anlamı.",
    example: "Göz → Görme organı · Ağır → Tartıda kilosu çok",
  },
  {
    num: "02",
    name: "Yan Anlam",
    badge: "BENZERLİK BAĞI",
    lead: "Temel anlamdan türeyen; onunla şekil, konum veya işlev benzerliğini koruyan anlam.",
    example: "Çantanın gözü · Masanın ayağı · Kapının kolu",
  },
  {
    num: "03",
    name: "Mecaz Anlam",
    badge: "TAM KOPUŞ",
    lead: "Sözcüğün gerçek anlamından tamamen uzaklaşıp soyut bir kavramı karşılaması.",
    example: "Tatlı dil (Nezaket) · Ağır söz (İncitici tavır) · Gözüm seni arıyor (Özlem)",
  },
  {
    num: "04",
    name: "Terim Anlam",
    badge: "UZMANLIK ALANI",
    lead: "Bir bilim, sanat, spor veya meslek dalına özgü özel kavramsal anlam.",
    example: "Kök (Matematik/Dilbilgisi) · Perde (Tiyatro/Müzik) · Kornea (Tıp)",
  },
];

export function Scene03MeaningTypes() {
  const containerRef = useRef<HTMLDivElement>(null);
  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const rowsRef = useRef<(HTMLDivElement | null)[]>([]);
  const sensoryRef = useRef<HTMLDivElement>(null);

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

      // Rows progressive entrance
      rowsRef.current.forEach((row) => {
        if (!row) return;

        gsap.fromTo(
          row,
          { opacity: 0.2, y: 40 },
          {
            opacity: 1,
            y: 0,
            duration: 0.6,
            ease: "power2.out",
            scrollTrigger: {
              trigger: row,
              start: "top 85%",
              end: "top 50%",
              scrub: 0.5,
            },
          }
        );
      });

      // Sensory strip entrance
      if (sensoryRef.current) {
        gsap.fromTo(
          sensoryRef.current,
          { opacity: 0, y: 35 },
          {
            opacity: 1,
            y: 0,
            ease: "power2.out",
            scrollTrigger: {
              trigger: sensoryRef.current,
              start: "top 90%",
              end: "top 65%",
              scrub: 0.5,
            },
          }
        );
      }
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-03"
      ref={containerRef}
      className="trk-scene trk-types-scene"
      aria-label="Dört Temel Anlam Türü"
    >
      <div className="trk-container">
        {/* Eyebrow */}
        <div ref={eyebrowRef} className="trk-eyebrow">
          <span>03 · ANLAM TÜRLERİ</span>
        </div>

        <h2 ref={headingRef} className="trk-section-heading">
          Sözcüğün dört temel boyutu.
        </h2>

        {/* Typographic Sequential List with scrubbed focus */}
        <div className="trk-types-flow">
          {TYPES.map((t, idx) => (
            <div
              key={t.num}
              ref={(el) => { rowsRef.current[idx] = el; }}
              className="trk-type-row"
            >
              <div className="type-row-header">
                <span className="type-num">{t.num}</span>
                <h3 className="type-title">{t.name}</h3>
                <span className="type-badge">{t.badge}</span>
              </div>

              <p className="type-lead">{t.lead}</p>
              <div className="type-example">
                <span className="ex-label">Örnek:</span>
                <span className="ex-text">{t.example}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Somut / Soyut & Duyu Aktarımı Minimal Banner */}
        <div ref={sensoryRef} className="trk-sensory-strip">
          <div className="sensory-item">
            <span className="sensory-tag">SOMUT ANLAM</span>
            <p className="sensory-p">Beş duyu organıyla algılanabilen varlıklar <em>(Taş, Işık, Ses, Rüzgâr)</em></p>
          </div>
          <div className="sensory-sep" aria-hidden="true">/</div>
          <div className="sensory-item">
            <span className="sensory-tag">SOYUT ANLAM</span>
            <p className="sensory-p">Duyularla algılanamayan, zihin ve hisle kavrananlar <em>(Sevgi, Akıl, Özgürlük)</em></p>
          </div>
          <div className="sensory-sep" aria-hidden="true">/</div>
          <div className="sensory-item trk-accent-text">
            <span className="sensory-tag">SOMUTTAN SOYUTA AKTARMA</span>
            <p className="sensory-p"><em>&ldquo;Yükü ağır&rdquo;</em> (Somut kilo) ➔ <em>&ldquo;Sorumluluğu ağır&rdquo;</em> (Soyut manevi yük)</p>
          </div>
        </div>
      </div>
    </section>
  );
}
