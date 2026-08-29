"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const FORMS = [
  {
    title: "AÇIKLAMA",
    cue: "Bilgi Verme / Öğretici",
    note: "Okura yeni bir bilgi öğretmek amacıyla yazılır; nesnel bir dil hakimdir.",
  },
  {
    title: "TARTIŞMA",
    cue: "Görüş Çürütme / İkna",
    note: "Yerleşik bir kanıyı yıkmak ve okurun fikrini değiştirmek hedeflenir.",
  },
  {
    title: "BETİMLEME (TASVİR)",
    cue: "Durağan / Sıfatlar Baskın",
    note: "Varlıkların nitelikleri sözcüklerle resim çizer gibi anlatılır; hareket yoktur.",
  },
  {
    title: "ÖYKÜLEME (HİKÂYE)",
    cue: "Hareket / Fiiller & Zaman",
    note: "Olay akışı, kişi, yer ve zaman ekseninde devinim halinde aktarılır.",
  },
];

const METHODS = [
  {
    title: "TANIMLAMA",
    cue: "“Bu Nedir?” Sorusu",
    note: "Bir kavramın temel niteliklerini eksiksiz açıklayan yargılardır.",
  },
  {
    title: "ÖRNEKLEME",
    cue: "Somutlaştırma",
    note: "Soyut bir düşünceyi zihinde canlandırmak için somut örnekler verme.",
  },
  {
    title: "KARŞILAŞTIRMA",
    cue: "Kıyaslama / Farklar",
    note: "İki durumu veya kavramı ortak ya da farklı yönleriyle tartma.",
  },
  {
    title: "TANIK GÖSTERME",
    cue: "Yetkin Kişiden Alıntı",
    note: "Düşünceyi kanıtlamak için tanınmış bir uzmanın sözünü doğrudan aktarma.",
  },
  {
    title: "SAYISAL VERİLER",
    cue: "İstatistik & Yüzdeler",
    note: "Grafik, anket ve rakamlarla bilginin güvenilirliğini kanıtlama.",
  },
  {
    title: "BENZETME",
    cue: "Nitelik Aktarımı",
    note: "Aralarında ilgi bulunan iki şeyden zayıf olanı güçlü olana benzetme.",
  },
];

export function Scene06Narrative() {
  const containerRef = useRef<HTMLDivElement>(null);
  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const grid1Ref = useRef<HTMLDivElement>(null);
  const grid2Ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
      // Header entrance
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

      // Grid 1 reveal
      gsap.fromTo(
        grid1Ref.current,
        { opacity: 0.2, y: 30 },
        {
          opacity: 1,
          y: 0,
          scrollTrigger: {
            trigger: grid1Ref.current,
            start: "top 85%",
            end: "top 55%",
            scrub: 0.5,
          },
        }
      );

      // Grid 2 reveal
      gsap.fromTo(
        grid2Ref.current,
        { opacity: 0.2, y: 30 },
        {
          opacity: 1,
          y: 0,
          scrollTrigger: {
            trigger: grid2Ref.current,
            start: "top 85%",
            end: "top 55%",
            scrub: 0.5,
          },
        }
      );
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-06"
      ref={containerRef}
      className="trk03-scene"
      aria-label="Anlatım Biçimleri ve Düşünceyi Geliştirme Yolları"
    >
      <div className="trk03-container">
        {/* Eyebrow */}
        <div ref={eyebrowRef} className="trk03-eyebrow">
          <span>06 · ANLATIM BİÇİMLERİ VE GELİŞTİRME YOLLARI</span>
        </div>

        {/* Section Heading */}
        <h2 ref={headingRef} className="trk03-section-heading">
          Yazarın üslup ve <span className="trk03-accent-sage">kanıt araçları.</span>
        </h2>

        <div className="trk03-narrative-section">
          {/* Group 1: 4 Anlatım Biçimi */}
          <div>
            <h3 className="trk03-subheading">4 Anlatım Biçimi (Genel Yaklaşım)</h3>
            <div ref={grid1Ref} className="trk03-narrative-grid">
              {FORMS.map((form) => (
                <div key={form.title} className="trk03-narrative-item">
                  <div className="trk03-narrative-title">{form.title}</div>
                  <span className="trk03-narrative-cue">{form.cue}</span>
                  <p className="trk03-narrative-note">{form.note}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Group 2: 6 Düşünceyi Geliştirme Yolu */}
          <div>
            <h3 className="trk03-subheading">6 Düşünceyi Geliştirme Yolu (Teknikler)</h3>
            <div ref={grid2Ref} className="trk03-narrative-grid">
              {METHODS.map((method) => (
                <div key={method.title} className="trk03-narrative-item">
                  <div className="trk03-narrative-title">{method.title}</div>
                  <span className="trk03-narrative-cue" style={{ color: "var(--trk03-gold)" }}>
                    {method.cue}
                  </span>
                  <p className="trk03-narrative-note">{method.note}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
