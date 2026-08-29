"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const PROBLEM_TYPES = [
  {
    title: "01 · SIRALAMA PROBLEMLERİ",
    approach: "Doğrusal Eksen & Zaman Şeması",
    note: "Kişi ya da nesnelerin 'önce/sonra, önünde/arkasında, üstünde/altında' gibi koşullarla 1'den N'ye eksen üzerine yerleştirilmesidir.",
  },
  {
    title: "02 · EŞLEŞTİRME PROBLEMLERİ",
    approach: "Satır-Sütun Tablosu",
    note: "Kişi - meslek - şehir gibi ikili veya üçlü niteliklerin tablodaki kesişim noktaları işaretlenerek (✓ / ✗) çözülür.",
  },
  {
    title: "03 · GRUPLAMA VE DAĞITIM",
    approach: "Kotalı Grup Havuzları",
    note: "Öğelerin belirli kotalara göre (A Grubu 3 kişi, B Grubu 2 kişi) gruplara ayrılması ve kısıtlarla elenmesidir.",
  },
  {
    title: "04 · KONUMLANDIRMA PROBLEMLERİ",
    approach: "Mekân & Kat Şeması",
    note: "Masa etrafında oturma, apartman katları, yan yana dükkânlar gibi fiziksel mekân düzenine göre şekil çizilerek çözülür.",
  },
  {
    title: "05 · KAN BAĞI VE TAKVİM",
    approach: "Soy Ağacı & Gün Döngüsü",
    note: "Akrabalık dereceleri için nesil ağacı; haftalık nöbet ve takvim soruları için ardışık gün şeması kullanılır.",
  },
];

export function Scene04Types() {
  const containerRef = useRef<HTMLDivElement>(null);
  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const ledeRef = useRef<HTMLParagraphElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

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
        ledeRef.current,
        { opacity: 0, y: 20 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.18
      );

      entranceTl.fromTo(
        gridRef.current,
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.24
      );
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-04"
      ref={containerRef}
      className="trk04-scene"
      aria-label="Sözel Mantığın 5 Problem Tipi"
    >
      <div className="trk04-container">
        {/* Eyebrow */}
        <div ref={eyebrowRef} className="trk04-eyebrow">
          <span>04 · PROBLEM TİPLERİ VE ŞEMA MODELLERİ</span>
        </div>

        {/* Section Heading */}
        <h2 ref={headingRef} className="trk04-section-heading">
          5 temel soru tipi, <span className="trk04-accent-indigo">5 farklı şema yaklaşımı.</span>
        </h2>

        <p ref={ledeRef} className="trk04-lede">
          ÖSYM sözel mantık testinde gelen 4 soru, daima bu 5 temel modelden birine dayalı tek bir ortak öncül metninden türetilir.
        </p>

        {/* 5 Types Grid on Canvas */}
        <div ref={gridRef} className="trk04-types-grid">
          {PROBLEM_TYPES.map((type) => (
            <div key={type.title} className="trk04-type-item">
              <div className="trk04-type-title">{type.title}</div>
              <span className="trk04-type-approach">{type.approach}</span>
              <p className="trk04-type-note">{type.note}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
