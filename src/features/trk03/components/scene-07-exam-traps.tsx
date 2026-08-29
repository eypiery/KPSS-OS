"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const TRAPS = [
  {
    wrong: "Ana düşünce mutlaka paragrafın ilk veya son cümlesinde aynen geçer.",
    right: "Hayır. Ana düşünce çoğu kez tek bir cümle olarak geçmez; parçanın bütününden ve tüm cümlelerin ortak iletisinden çıkarılır.",
    reflex: "ÖSYM Refleksi: 'Hangi cümle ana düşüncedir?' değil, 'Yazarın asıl anlatmak istediği nedir?' sorulur.",
  },
  {
    wrong: "'Değinilmemiştir' sorularında bilginin mantıken doğru olup olmadığına bakılır.",
    right: "Hayır. Bilgi dış dünyada doğru olsa dahi metinde açıkça yer almıyorsa 'değinilmemiştir' kabul edilir.",
    reflex: "Sınav Kuralı: Seçeneklerin dördü metinde vardır; kendi genel bilgini değil, yalnızca metni esas al.",
  },
  {
    wrong: "Akışı bozan cümle mutlaka yanlış veya saçma bir bilgi içerir.",
    right: "Hayır. Cümledeki bilgi bilimsel olarak doğru olsa bile o anki konudan koptuğu için akışı bozar.",
    reflex: "Örnek: Edebiyatın dönüştürücü gücü anlatılırken araya matbaanın icadını sıkıştırmak akışı bozar.",
  },
  {
    wrong: "Sıralama sorularında her seçeneğin başı sırayla denenmelidir.",
    right: "Hayır. Giriş cümlesi bağlaçsız ve zamirsiz bağımsız cümledir; ilk cümleyi bulmak şıkları doğrudan eler.",
    reflex: "Kritik Anahtar: 'Bu, o, ancak, çünkü' ile başlayan cümleler ASLA giriş cümlesi olamaz.",
  },
  {
    wrong: "Parçada sıfatların çokluğu metni otomatikman öyküleme yapar.",
    right: "Hayır. Niteleme sıfatları ve durağan görünüm Betimleme'ye; çekimli fiiller ve zaman akışı Öyküleme'ye aittir.",
    reflex: "Ayrım: Betimleme durağan bir fotoğraf, Öyküleme hareketli bir film şerididir.",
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
        { opacity: 0, y: 25 },
        { opacity: 1, y: 0, ease: "power2.out" }
      );

      headerTl.fromTo(
        headingRef.current,
        { opacity: 0, y: 35 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.1
      );

      headerTl.fromTo(
        ledeRef.current,
        { opacity: 0, y: 20 },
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
      className="trk03-scene"
      aria-label="KPSS Paragraf Sınav Tuzakları"
    >
      <div className="trk03-container">
        {/* Eyebrow */}
        <div ref={eyebrowRef} className="trk03-eyebrow">
          <span>07 · SINAV TUZAKLARI</span>
        </div>

        {/* Section Heading */}
        <h2 ref={headingRef} className="trk03-section-heading">
          Burada <span className="trk03-accent-rose">hata yapılıyor.</span>
        </h2>

        <p ref={ledeRef} className="trk03-lede">
          ÖSYM&apos;nin Paragraf testinde (yaklaşık 15 soru) adayları en çok düşürdüğü 5 kritik yanılgı ve doğru sınav refleksleri.
        </p>

        {/* The Strikethrough Typographic Corrections Stream */}
        <div className="trk03-traps-stream">
          {TRAPS.map((item, idx) => (
            <div
              key={idx}
              ref={(el) => { rowsRef.current[idx] = el; }}
              className="trk03-trap-row"
            >
              <span className="trk03-trap-num">0{idx + 1}</span>

              <div className="trk03-trap-content">
                {/* Misconception with scrubbed strikethrough line */}
                <div className="trk03-wrong-text-wrapper">
                  <span className="trk03-wrong-text">&ldquo;{item.wrong}&rdquo;</span>
                  <div
                    ref={(el) => { strikeLinesRef.current[idx] = el; }}
                    className="trk03-strike-line"
                  />
                </div>

                {/* Clear Correction */}
                <div
                  ref={(el) => { rightsRef.current[idx] = el; }}
                  className="trk03-right-text"
                >
                  <strong>{item.right}</strong>
                </div>

                {/* Quick exam reflex */}
                <div className="trk03-trap-reflex-note">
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
