"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene02Triad() {
  const containerRef = useRef<HTMLDivElement>(null);
  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const ledeRef = useRef<HTMLParagraphElement>(null);
  const triadRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);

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
        { opacity: 0, letterSpacing: "0.4em" },
        { opacity: 1, letterSpacing: "0.2em", ease: "power2.out" }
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
        triadRef.current,
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.24
      );

      entranceTl.fromTo(
        noteRef.current,
        { opacity: 0, y: 20 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.3
      );
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-02"
      ref={containerRef}
      className="trk03-scene"
      aria-label="Konu, Ana Düşünce, Yardımcı Düşünce ve Başlık Ayrımı"
    >
      <div className="trk03-container">
        {/* Eyebrow */}
        <div ref={eyebrowRef} className="trk03-eyebrow">
          <span>02 · KAPSAM, YARGI VE YARDIMCI DÜŞÜNCE</span>
        </div>

        {/* Section Heading */}
        <h2 ref={headingRef} className="trk03-section-heading">
          Neyi anlatıyor, <span className="trk03-accent-gold">ne demek istiyor?</span>
        </h2>

        <p ref={ledeRef} className="trk03-lede">
          ÖSYM paragraf sorularındaki temel kilit; konunun genel çerçevesi, yazarın savunduğu ana düşünce ve onu destekleyen yardımcı düşüncelerin kesin ayrımıdır.
        </p>

        {/* 4-Column Canvas Grid */}
        <div ref={triadRef} className="trk03-triad-stream">
          {/* Col 1: Konu */}
          <div className="trk03-triad-col">
            <span className="trk03-triad-tag">01 · KONU (NE ANLATIYOR?)</span>
            <div className="trk03-triad-question">Genel Çerçeve & Alan</div>
            <div className="trk03-triad-example">&ldquo;Kitap okuma alışkanlığı&rdquo;</div>
            <p className="trk03-triad-desc">
              Paragrafın bütününde ne hakkında konuşulduğudur; yargı bildirmez, kapsayıcı bir kavramdır.
            </p>
          </div>

          {/* Col 2: Ana Düşünce */}
          <div className="trk03-triad-col">
            <span className="trk03-triad-tag" style={{ color: "var(--trk03-gold)" }}>
              02 · ANA DÜŞÜNCE (NE DEMEK İSTİYOR?)
            </span>
            <div className="trk03-triad-question trk03-accent-gold">Temel İleti & Yargı</div>
            <div className="trk03-triad-example trk03-accent-gold">
              &ldquo;Düzenli okuma, bireyin eleştirel düşünme gücünü geliştirir.&rdquo;
            </div>
            <p className="trk03-triad-desc">
              Yazarın okura iletmek istediği asıl iletidir; metnin bütününe hakim tek bir yargı bildirir.
            </p>
          </div>

          {/* Col 3: Yardımcı Düşünce */}
          <div className="trk03-triad-col">
            <span className="trk03-triad-tag" style={{ color: "var(--trk03-plum)" }}>
              03 · YARDIMCI DÜŞÜNCE (DEĞİNİLMİŞ Mİ?)
            </span>
            <div className="trk03-triad-question" style={{ color: "var(--trk03-plum)" }}>
              Destekleyici Ara Bilgiler
            </div>
            <div className="trk03-triad-example">&ldquo;Kelime dağarcığını zenginleştirir...&rdquo;</div>
            <p className="trk03-triad-desc">
              Ana fikri besleyen detaylardır. <strong>&ldquo;Değinilmemiştir / çıkarılamaz&rdquo;</strong> sorularının hedefidir; metinde geçmeyen seçenek aranır.
            </p>
          </div>

          {/* Col 4: Başlık */}
          <div className="trk03-triad-col">
            <span className="trk03-triad-tag" style={{ color: "var(--trk03-sage)" }}>
              04 · BAŞLIK (EN KISA ÖZET)
            </span>
            <div className="trk03-triad-question" style={{ color: "var(--trk03-sage)" }}>
              Metnin Çatısı
            </div>
            <div className="trk03-triad-example">&ldquo;Okumanın Zihinsel Gücü&rdquo;</div>
            <p className="trk03-triad-desc">
              Paragrafın hem konusunu hem de ana düşüncesini en öz ve vurucu biçimde özetleyen ifadedir.
            </p>
          </div>
        </div>

        {/* Distinction Rule Callout on Canvas */}
        <div ref={noteRef} className="trk03-intruder-bridge-note mt-8">
          <strong className="trk03-accent-gold">Kritik Sınav Ayrımı:</strong> Parçada geçen her doğru ve önemli bilgi ana düşünce değildir.
          Yardımcı düşünceler metnin içinde geçer ancak yalnızca birer parçadır; <strong>ana düşünce ise parçanın tamamını kucaklayan tek hükümdür.</strong>
        </div>
      </div>
    </section>
  );
}
