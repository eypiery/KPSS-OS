"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const TRAPS = [
  {
    wrong: "Sayısal veri içeren her cümle otomatikman nesneldir.",
    right: "Hayır. Sayısal veri bulunsa bile değerlendirme kısmı ('en başarılı', 'harika') özelse cümle özneldir.",
    reflex: "ÖSYM Tuzağı: 'Yılın en başarılı 3 yazarından biridir' cümlesi 'en başarılı' sebebiyle özneldir.",
  },
  {
    wrong: "Amaç-sonuç cümlelerinde hedeflenen amacın gerçekleştiği çıkarılabilir.",
    right: "Hayır. Amaç-sonuçta amaç geleceğe dönük bir hedeftir; gerçekleşip gerçekleşmediği belirsizdir.",
    reflex: "ÖSYM Tuzağı: 'Sınavı kazanmak için çalıştı' cümlesinden sınavı kazandığı ASLA çıkarılamaz.",
  },
  {
    wrong: "Neden-sonuç ile amaç-sonuç ilişkisi aynı mantıkla çalışır.",
    right: "Hayır. Neden-sonuçta neden gerçekleşmiştir (-dığı için); amaç-sonuçta amaç henüz olmamıştır (-mek için).",
    reflex: "Kritik Ayrım: 'Hasta olduğu için gelmedi' (Neden) ≠ 'İyileşmek için dinlendi' (Amaç)",
  },
  {
    wrong: "'Cümleden kesinlikle çıkarılır' sorularında örtülü ya da sezdirilen bilgi kabul edilir.",
    right: "Hayır. 'Kesinlikle çıkarılır' sorularında YALNIZCA açıkça söylenmiş bilgi doğru kabul edilir.",
    reflex: "Sınav Kuralı: Sezgisel eklemeler ve örtülü çıkarımlar kesin yargı sorularında çeldiricidir.",
  },
  {
    wrong: "Cümlede 'daha, en, göre' varsa neden-sonuç aranabilir.",
    right: "Hayır. 'Daha, en, göre, kadar' karşılaştırma bildirir; sebep bağlacı yoksa neden-sonuç aranmaz.",
    reflex: "Örnek: 'Bu kitap diğerine göre daha akıcı' ➔ Karşılaştırma Cümlesi.",
  },
];

export function Scene07ExamTraps() {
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
      id="scene-07"
      ref={containerRef}
      className="trk02-scene trk02-traps-scene"
      aria-label="KPSS Cümlede Anlam Sınav Tuzakları"
    >
      <div className="trk02-container">
        {/* Eyebrow with Entrance Animation */}
        <div ref={eyebrowRef} className="trk02-eyebrow">
          <span>07 · SINAV TUZAKLARI</span>
        </div>

        {/* Section Heading */}
        <h2 ref={headingRef} className="trk02-section-heading">
          Burada <span className="trk02-accent-text">hata yapılıyor.</span>
        </h2>

        <p ref={ledeRef} className="trk02-lede">
          ÖSYM&apos;nin Cümlede Anlam sorularında kurduğu 5 çeldirici yanılgı ve soruyu saniyeler içinde doğru çözdüren sınav refleksleri.
        </p>

        {/* The Strikethrough Typographic Corrections Stream */}
        <div className="trk02-traps-stream">
          {TRAPS.map((item, idx) => (
            <div
              key={idx}
              ref={(el) => { rowsRef.current[idx] = el; }}
              className="trk02-trap-row"
            >
              <span className="trk02-trap-num">0{idx + 1}</span>

              <div className="trk02-trap-content">
                {/* Misconception with scrubbed strikethrough line */}
                <div className="trk02-wrong-text-wrapper">
                  <span className="trk02-wrong-text">&ldquo;{item.wrong}&rdquo;</span>
                  <div
                    ref={(el) => { strikeLinesRef.current[idx] = el; }}
                    className="trk02-strike-line"
                  />
                </div>

                {/* Clear Correction */}
                <div
                  ref={(el) => { rightsRef.current[idx] = el; }}
                  className="trk02-right-text"
                >
                  <strong>{item.right}</strong>
                </div>

                {/* Quick exam reflex */}
                <div className="trk02-trap-reflex-note">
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
