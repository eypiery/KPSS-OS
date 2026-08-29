"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const STEPS = [
  {
    num: "01",
    title: "GÖRSELLEŞTİR VE ŞEMA KUR",
    desc: "Problemdeki değişkenleri (kişi, şehir, nesne, sıra) asla zihinde tutmaya çalışma. Bir sıralama ekseni ya da kompakt tablo oluştur.",
  },
  {
    num: "02",
    title: "KESİN İPUCUNDAN BAŞLA",
    desc: "“Yalnız, hemen, en başta, en sonda” gibi tek olasılık içeren sınırlayıcı ipuçlarını doğrudan ilgili slotlara sabitle.",
  },
  {
    num: "03",
    title: "OLUMSUZ İPUÇLARIYLA ELE",
    desc: "“X, Y'nin yanında değildir”, “A ilk sırada olamaz” gibi olumsuz kısıtlarla imkânsız ihtimalleri tablodan temizle.",
  },
  {
    num: "04",
    title: "ZORUNLU SONUCA ULAŞ",
    desc: "Kural ihlali üreten senaryoları at. Geriye kalan tek geçerli dizilim kesin cevabı verir.",
  },
];

export function Scene02Steps() {
  const containerRef = useRef<HTMLDivElement>(null);
  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const ledeRef = useRef<HTMLParagraphElement>(null);
  const stepsRef = useRef<HTMLDivElement>(null);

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
        stepsRef.current,
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.24
      );
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-02"
      ref={containerRef}
      className="trk04-scene"
      aria-label="Evrensel 4 Adımlı Çözüm Stratejisi"
    >
      <div className="trk04-container">
        {/* Eyebrow */}
        <div ref={eyebrowRef} className="trk04-eyebrow">
          <span>02 · EVRENSEL ÇÖZÜM STRATEJİSİ</span>
        </div>

        {/* Section Heading */}
        <h2 ref={headingRef} className="trk04-section-heading">
          Her sözel mantık sorusunu <span className="trk04-accent-indigo">çözen 4 adım.</span>
        </h2>

        <p ref={ledeRef} className="trk04-lede">
          Sorunun uzunluğu ya da karmaşıklığı ne olursa olsun, doğru akıl yürütme daima aynı sistematik sırayı takip eder.
        </p>

        {/* 4 Steps Grid on Canvas */}
        <div ref={stepsRef} className="trk04-steps-stream">
          {STEPS.map((step) => (
            <div key={step.num} className="trk04-step-col">
              <span className="trk04-step-num">{step.num} · ADIM</span>
              <div className="trk04-step-title">{step.title}</div>
              <p className="trk04-step-desc">{step.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
