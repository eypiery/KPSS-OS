"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const GROUPS = [
  {
    type: "DOLAYLAMA",
    tagline: "Tek kavram, birden çok sözcük",
    leadExample: "Meşin yuvarlak",
    target: "Top (Futbol Topu)",
    extra: "Derya kuzusu (Balık) · Kara elmas (Kömür) · Beyaz cam (Televizyon)",
    rule: "Bir sözcükle anlatılabilecek kavramı anlatımı zenginleştirmek için birden çok sözcükle karşılama.",
  },
  {
    type: "GÜZEL ADLANDIRMA",
    tagline: "Ürkütücü kavramı inceltme",
    leadExample: "İnce hastalık",
    target: "Verem (Tüberküloz)",
    extra: "Son yolculuk (Ölüm) · Görme engelli (Kör) · Işıklar içinde uyumak",
    rule: "Kaba, korkulan veya tabu sayılan kavramları daha zarif ve yumuşak bir dille anma.",
  },
  {
    type: "İKİLEME",
    tagline: "Yineleme ile anlamı pekiştirme",
    leadExample: "Yavaş yavaş",
    target: "Pekiştirme ve Akıcılık",
    extra: "Eğri büğrü · Sessiz sedasız · Ev bark · Çer çöp",
    rule: "Anlatımı güçlendirmek için sözcüklerin yinelenmesi. (Kritik Sınav Kuralı: İkilemelerin arasına ASLA virgül girmez!)",
  },
];

export function Scene07WordGroups() {
  const containerRef = useRef<HTMLDivElement>(null);
  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const rowsRef = useRef<(HTMLDivElement | null)[]>([]);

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

      // Rows entrance
      rowsRef.current.forEach((row) => {
        if (!row) return;

        gsap.fromTo(
          row,
          { opacity: 0.2, y: 35 },
          {
            opacity: 1,
            y: 0,
            duration: 0.6,
            ease: "power2.out",
            scrollTrigger: {
              trigger: row,
              start: "top 85%",
              end: "top 55%",
              scrub: 0.5,
            },
          }
        );
      });
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-07"
      ref={containerRef}
      className="trk-scene trk-groups-scene"
      aria-label="Söz Öbeklerinde Anlam"
    >
      <div className="trk-container">
        {/* Eyebrow with Entrance Animation */}
        <div ref={eyebrowRef} className="trk-eyebrow">
          <span>07 · SÖZ ÖBEKLERİ</span>
        </div>

        {/* Section Heading with Entrance Animation */}
        <h2 ref={headingRef} className="trk-section-heading">
          Dilin zenginlik katmanları.
        </h2>

        {/* Minimal 3-part layout */}
        <div className="trk-groups-stream">
          {GROUPS.map((g, idx) => (
            <div
              key={g.type}
              ref={(el) => { rowsRef.current[idx] = el; }}
              className="trk-group-row"
            >
              <div className="group-row-header">
                <span className="group-badge">{g.type}</span>
                <span className="group-tagline">{g.tagline}</span>
              </div>

              <div className="group-main-pair">
                <span className="group-example">&ldquo;{g.leadExample}&rdquo;</span>
                <span className="group-arrow">➔</span>
                <span className="group-target">{g.target}</span>
              </div>

              <p className="group-rule">{g.rule}</p>
              <div className="group-extra">
                <span className="extra-label">Sık Çıkanlar:</span>
                <span className="extra-text">{g.extra}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
