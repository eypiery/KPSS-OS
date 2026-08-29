"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const ORDER_RULES = [
  {
    title: "01 · GİRİŞ CÜMLESİ BAĞIMSIZDIR",
    desc: "Giriş cümlesi kendinden önce bir cümle varmış hissi vermez. 'Bu, o, bunlar, ancak, çünkü, oysa, bundan dolayı' gibi bağlayıcı zamir ve bağlaçlarla ASLA başlamaz.",
  },
  {
    title: "02 · GÖNDERİM KELİMELERİ ZİNCİRİ",
    desc: "'Bu durum...', 'Söz konusu gelişme...', 'Nitekim...' gibi ifadeler kendinden önceki cümlenin ne olduğunu doğrudan işaret eder. Bu kelimeleri takip etmek sıralamayı saniyeler içinde çözer.",
  },
  {
    title: "03 · BOŞLUĞA VE SONA CÜMLE GETİRME",
    desc: "Metnin ortasındaki veya sonundaki boşluğa getirilecek cümle, hem kendinden önceki cümlenin düşüncesini devam ettirmeli hem de varsa kendinden sonrakine mantıksal zemin hazırlamalıdır.",
  },
  {
    title: "04 · TEK GİRİŞ CÜMLESİ ÇOĞU ŞIKKI ELER",
    desc: "ÖSYM sıralama sorularında seçeneklerin başındaki ilk rakamlara bakıldığında, bağımsız giriş cümlesi tespit edildiği an 3 veya 4 seçenek doğrudan elenir.",
  },
];

export function Scene05Order() {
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
        { opacity: 0, y: 25 },
        { opacity: 1, y: 0, ease: "power2.out" }
      );

      headerTl.fromTo(
        headingRef.current,
        { opacity: 0, y: 35 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.1
      );

      // Rows progressive reveal
      rowsRef.current.forEach((row) => {
        if (!row) return;

        gsap.fromTo(
          row,
          { opacity: 0.2, y: 30 },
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
      id="scene-05"
      ref={containerRef}
      className="trk03-scene"
      aria-label="Cümle Sıralama, Boşluk Tamamlama ve Giriş Cümlesi Kuralları"
    >
      <div className="trk03-container">
        {/* Eyebrow */}
        <div ref={eyebrowRef} className="trk03-eyebrow">
          <span>05 · SIRALAMA VE PARAGRAF TAMAMLAMA</span>
        </div>

        {/* Section Heading */}
        <h2 ref={headingRef} className="trk03-section-heading">
          Cümleleri birbirine bağlayan <span className="trk03-accent-gold">görünmez bağlaçlar.</span>
        </h2>

        {/* Clean Canvas Stream */}
        <div className="trk03-order-stream">
          {ORDER_RULES.map((rule, idx) => (
            <div
              key={rule.title}
              ref={(el) => { rowsRef.current[idx] = el; }}
              className="trk03-order-key-row"
            >
              <div className="trk03-order-rule-title">{rule.title}</div>
              <div className="trk03-order-rule-desc">{rule.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
