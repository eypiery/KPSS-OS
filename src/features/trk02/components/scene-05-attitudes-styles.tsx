"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const ATTITUDES = [
  {
    title: "SİTEM vs. YAKINMA",
    badge: "KRİTİK DUYGU AYRIMI",
    left: {
      tag: "SİTEM (DOĞRUDAN MUHATABA)",
      quote: "“Bize kadar geldin de bir kahvemi içmedin.”",
      note: "Kırgınlık doğrudan kişinin yüzüne, muhataba söylenir.",
    },
    right: {
      tag: "YAKINMA (BAŞKASINA ŞİKAYET)",
      quote: "“Ne zaman bir iş versek hep savsaklar.”",
      note: "Kişinin arkasından üçüncü şahıslara dert yanılır ve şikayet edilir.",
    },
  },
  {
    title: "ÜSLUP vs. İÇERİK",
    badge: "ANLATIM AYRIMI",
    left: {
      tag: "ÜSLUP (NASIL ANLATMIŞ?)",
      quote: "“Yalın, duru ve süssüz bir Türkçe kullanmış.”",
      note: "Yazarın dili, anlatım biçimi ve cümle yapısıdır.",
    },
    right: {
      tag: "İÇERİK (NE ANLATMIŞ?)",
      quote: "“Romanında köyden kente göç eden bir aileyi işlemiş.”",
      note: "Eserde ele alınan konu, tema ve olay örgüsüdür.",
    },
  },
  {
    title: "TANIM CÜMLESİ",
    badge: "NEDİR? ÖLÇÜTÜ",
    left: {
      tag: "TANIM NİTELİĞİ TAŞIR",
      quote: "“Lirik şiir, coşkulu duyguların dile getirildiği türdür.”",
      note: "“Lirik şiir nedir?” sorusuna eksiksiz cevap verir; kavramı açıklar.",
    },
    right: {
      tag: "AÇIKLAMA / YORUM (TANIM DEĞİLDİR)",
      quote: "“Şiir okumak insanı dinlendirir ve huzur verir.”",
      note: "Şiirin etkisini anlatır ama “Şiir nedir?” sorusunu tanımlamaz.",
    },
  },
  {
    title: "ÖN YARGI vs. VARSAYIM",
    badge: "ZAMAN & HÜKÜM AYRIMI",
    left: {
      tag: "ÖN YARGI (PEŞİN HÜKÜM)",
      quote: "“Bu yeni proje kesinlikle tutmayacak.”",
      note: "Henüz sonuçlanmamış bir eylem hakkında peşin olumsuz hüküm verilir.",
    },
    right: {
      tag: "VARSAYIM (BİR AN İÇİN KABUL ETME)",
      quote: "“Diyelim ki sınavı birincilikle kazandın...”",
      note: "Gerçekleşmemiş bir durumu geçici olarak olmuş gibi kabul etmektir (tut ki, farz et ki).",
    },
  },
];

export function Scene05AttitudesStyles() {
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

      // Rows progressive entrance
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
      className="trk02-scene trk02-attitudes-scene"
      aria-label="Tutum, Duygu ve Anlatım Türleri"
    >
      <div className="trk02-container">
        {/* Eyebrow */}
        <div ref={eyebrowRef} className="trk02-eyebrow">
          <span>05 · TUTUM, DUYGU VE ANLATIM</span>
        </div>

        <h2 ref={headingRef} className="trk02-section-heading">
          Cümleye can veren duygusal ve yapısal tonlar.
        </h2>

        {/* Clean Canvas Stream (No enclosed boxes) */}
        <div className="trk02-attitudes-stream">
          {ATTITUDES.map((item, idx) => (
            <div
              key={item.title}
              ref={(el) => { rowsRef.current[idx] = el; }}
              className="trk02-attitude-row"
            >
              <div className="trk02-att-header">
                <span className="trk02-att-badge">{item.badge}</span>
                <span className="trk02-att-sub">{item.title}</span>
              </div>

              <div className="trk02-att-pair-grid">
                <div className="trk02-att-block">
                  <span className="trk02-att-item-tag">{item.left.tag}</span>
                  <div className="trk02-att-item-quote">{item.left.quote}</div>
                  <p className="trk02-att-item-note">{item.left.note}</p>
                </div>

                <div className="trk02-att-block">
                  <span className="trk02-att-item-tag" style={{ color: "var(--trk02-accent)" }}>
                    {item.right.tag}
                  </span>
                  <div className="trk02-att-item-quote trk02-accent-text">{item.right.quote}</div>
                  <p className="trk02-att-item-note">{item.right.note}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
