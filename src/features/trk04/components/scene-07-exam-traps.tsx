"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const EXAM_TRAPS = [
  {
    num: "01",
    wrong: "Şema kurmadan, öncülleri zihinde tutarak şıkları denemek.",
    right: "Koşulları mutlaka yazılı bir eksene ya da tabloya dökmek.",
    note: "Zihinde tutmaya çalışmak dallanma yaratır ve 4 soruda da süre/puan kaybına yol açar.",
  },
  {
    num: "02",
    wrong: "Tek bir senaryoda tutan ihtimali 'kesinlikle doğrudur' saymak.",
    right: "Tüm geçerli dizilimlerde istisnasız gerçekleşen durumu aramak.",
    note: "Tek bir karşıt senaryo dahi varsa o şık 'kesin doğru' olamaz, sadece 'olabilir'dir.",
  },
  {
    num: "03",
    wrong: "Olumsuz ipucunu ('X, Y\\'nin yanında değil') doğrudan yerleştirmeye çalışmak.",
    right: "Olumsuz ipucuyla imkânsız slotları kapatıp kalan ihtimalleri daraltmak.",
    note: "Olumsuz öncüller pozitif konum vermez, eleme filtresi görevi görür.",
  },
  {
    num: "04",
    wrong: "Sıralama yönünü baştan sabitlemeyip 'önce/sonra'yı karıştırmak.",
    right: "1'den N'ye eksen yönünü (1 = En Önce / En Başta) en baştan çizmek.",
    note: "Yön karışıklığı, kurulan doğru mantığın ters şıkka işaretlenmesine sebep olur.",
  },
  {
    num: "05",
    wrong: "'Kesinlikle yanlıştır' sorusunda olası geçerli durumları aramak.",
    right: "Öncüllerle doğrudan çelişen, hiçbir dizilimde imkânı olmayan şıkkı bulmak.",
    note: "Soru kökünün olumsuzluğu ters okunmamalıdır; imkânsız olan aranır.",
  },
];

export function Scene07ExamTraps() {
  const containerRef = useRef<HTMLDivElement>(null);
  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const trapsRef = useRef<(HTMLDivElement | null)[]>([]);
  const linesRef = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
      // 1. Header entrance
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
        { opacity: 0, scale: 0.95 },
        { opacity: 1, scale: 1, ease: "power2.out" }
      );

      headerTl.fromTo(
        headingRef.current,
        { opacity: 0, y: 35 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.1
      );

      // 2. Traps scrubbed strikethrough lines
      trapsRef.current.forEach((trap, idx) => {
        if (!trap) return;
        const line = linesRef.current[idx];

        const trapTl = gsap.timeline({
          scrollTrigger: {
            trigger: trap,
            start: "top 85%",
            end: "top 50%",
            scrub: 0.5,
          },
        });

        trapTl.fromTo(
          trap,
          { opacity: 0.2, y: 25 },
          { opacity: 1, y: 0, ease: "power2.out" }
        );

        if (line) {
          trapTl.fromTo(
            line,
            { scaleX: 0 },
            { scaleX: 1, ease: "power2.inOut" },
            0.15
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
      className="trk04-scene"
      aria-label="KPSS Sözel Mantık Sınav Tuzakları"
    >
      <div className="trk04-container">
        {/* Eyebrow */}
        <div ref={eyebrowRef} className="trk04-eyebrow">
          <span>07 · KPSS SINAV TUZAKLARI</span>
        </div>

        {/* Section Heading */}
        <h2 ref={headingRef} className="trk04-section-heading">
          Puan kaybettiren <span className="trk04-accent-rose">5 kritik yanılgı.</span>
        </h2>

        {/* Stream of Traps with Scrubbed Strikethrough */}
        <div className="trk04-traps-stream">
          {EXAM_TRAPS.map((trap, idx) => (
            <div
              key={trap.num}
              ref={(el) => { trapsRef.current[idx] = el; }}
              className="trk04-trap-row"
            >
              <div className="trk04-trap-num">{trap.num}</div>

              <div className="trk04-trap-content">
                {/* Wrong assumption with scrubbed red strikethrough line */}
                <div className="trk04-wrong-text-wrapper">
                  <span className="trk04-wrong-text">{trap.wrong}</span>
                  <div
                    ref={(el) => { linesRef.current[idx] = el; }}
                    className="trk04-strike-line"
                  />
                </div>

                {/* Right reflex */}
                <div className="trk04-right-text">{trap.right}</div>

                {/* Exam Reflex Note */}
                <div className="trk04-trap-reflex-note">
                  <strong>Refleks:</strong> {trap.note}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
