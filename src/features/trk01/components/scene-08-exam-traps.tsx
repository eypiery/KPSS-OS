"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const TRAPS = [
  {
    wrong: "Yan anlam ile mecaz anlam aynı şeydir.",
    right: "Hayır. Temel anlamla benzerlik bağı sürüyorsa Yan anlam, bağ tamamen kopup soyutlaşmışsa Mecaz anlamdır.",
    reflex: "Örnek: 'Çantanın gözü' (Bağ var = Yan) ≠ 'Gözümden düştü' (Bağ koptu = Mecaz)",
  },
  {
    wrong: "Deyimler de atasözleri gibi öğüt ve hayat dersi verir.",
    right: "Hayır. Deyimler yalnızca anlık bir durumu ve duyguyu tasvir eder. Genel kural koyup öğüt bildirenler Atasözüdür.",
    reflex: "Örnek: 'Etekleri zil çalmak' (Deyim - Durum) vs 'Damlaya damlaya göl olur' (Atasözü - Öğüt)",
  },
  {
    wrong: "'kar' ile 'kâr' sesteştir.",
    right: "Hayır. Düzeltme işareti (^) telaffuzu inceltir ve uzatır; okunuşu değiştirdiği için sesteşliği bozar.",
    reflex: "ÖSYM Soru Kalıbı: 'kar ≠ kâr', 'hala ≠ hâlâ', 'alem ≠ âlem' çiftleri asla sesteş kabul edilmez.",
  },
  {
    wrong: "Sözcüğün tek başına anlamına bakılarak gerçek/mecaz olduğuna karar verilir.",
    right: "Hayır. Türkçede sözcüğün anlamını YALNIZCA içinde yer aldığı cümlenin bağlamı belirler.",
    reflex: "Örnek: 'Bıçak keskin' (Gerçek Anlam) vs 'Keskin zeka' (Mecaz Anlam)",
  },
  {
    wrong: "İkilemelerin arasına virgül konabilir.",
    right: "Hayır. İkilemeler kalıplaşmış söz öbekleridir; aralarına hiçbir noktalama işareti girmez.",
    reflex: "Örnek: 'Eğri büğrü yollar' (Doğru) · 'Eğri, büğrü yollar' (Yazım Yanlışı)",
  },
];

export function Scene08ExamTraps() {
  const containerRef = useRef<HTMLDivElement>(null);
  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const ledeRef = useRef<HTMLParagraphElement>(null);

  const rowsRef = useRef<(HTMLDivElement | null)[]>([]);
  const strikeLinesRef = useRef<(HTMLDivElement | null)[]>([]);
  const rightsRef = useRef<(HTMLDivElement | null)[]>([]);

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

      headerTl.fromTo(
        ledeRef.current,
        { opacity: 0, y: 25 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.2
      );

      // Traps row-by-row strikethrough animation
      rowsRef.current.forEach((row, idx) => {
        if (!row) return;

        const strikeLine = strikeLinesRef.current[idx];
        const rightText = rightsRef.current[idx];

        if (strikeLine && rightText) {
          const tl = gsap.timeline({
            scrollTrigger: {
              trigger: row,
              start: "top 80%",
              end: "top 40%",
              scrub: 0.5,
            },
          });

          // Draw the strike line from left to right
          tl.fromTo(
            strikeLine,
            { scaleX: 0 },
            { scaleX: 1, ease: "none", duration: 0.5 }
          );

          // Reveal the right correction
          tl.fromTo(
            rightText,
            { opacity: 0.2, y: 15 },
            { opacity: 1, y: 0, ease: "power2.out", duration: 0.4 },
            0.2
          );
        }
      });
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-08"
      ref={containerRef}
      className="trk-scene trk-traps-scene"
      aria-label="KPSS Sınav Tuzakları"
    >
      <div className="trk-container">
        {/* Eyebrow with Entrance Animation */}
        <div ref={eyebrowRef} className="trk-eyebrow">
          <span>08 · SINAV TUZAKLARI</span>
        </div>

        {/* Section Heading with Entrance Animation */}
        <h2 ref={headingRef} className="trk-section-heading">
          Burada <span className="trk-accent-text">hata yapılıyor.</span>
        </h2>

        <p ref={ledeRef} className="trk-lede">
          ÖSYM&apos;nin en sık kurduğu 5 çeldirici yanılgı ve soruyu saniyeler içinde doğru çözdüren sınav refleksleri.
        </p>

        {/* The Strikethrough Typographic Corrections Stream */}
        <div className="trk-corrections-stream">
          {TRAPS.map((item, idx) => (
            <div
              key={idx}
              ref={(el) => { rowsRef.current[idx] = el; }}
              className="trk-correction-row"
            >
              <span className="trk-corr-num">0{idx + 1}</span>

              <div className="trk-corr-content">
                {/* Misconception with scrubbed strikethrough line */}
                <div className="trk-wrong-text-wrapper">
                  <span className="trk-wrong-text">&ldquo;{item.wrong}&rdquo;</span>
                  <div
                    ref={(el) => { strikeLinesRef.current[idx] = el; }}
                    className="trk-strike-scrub-line"
                  />
                </div>

                {/* Clear Correction */}
                <div
                  ref={(el) => { rightsRef.current[idx] = el; }}
                  className="trk-right-text"
                >
                  <strong>{item.right}</strong>
                </div>

                {/* Quick exam reflex */}
                <div className="trk-reflex-note">
                  {item.reflex}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
