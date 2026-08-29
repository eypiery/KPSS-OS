"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene04Split() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);

  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const indicatorRef = useRef<HTMLDivElement>(null);
  const block2Ref = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
      // 1. Entrance animation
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

      // 2. GPU-Accelerated Pinned Scrubbed Split Timeline (No DOM height layout-shifts)
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: containerRef.current,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.6,
          pin: stickyRef.current,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
      });

      // Initial state
      gsap.set(indicatorRef.current, { opacity: 0, scaleX: 0, transformOrigin: "left center" });
      gsap.set(block2Ref.current, { y: 0 });
      gsap.set(noteRef.current, { opacity: 0, y: 15 });

      // 0.30 -> 0.70 : Translate Block 2 downwards and reveal divider line (GPU-friendly)
      tl.to(block2Ref.current, {
        y: 48,
        ease: "power2.out",
        duration: 0.35,
      }, 0.3);

      tl.to(indicatorRef.current, {
        opacity: 1,
        scaleX: 1,
        ease: "power2.out",
        duration: 0.25,
      }, 0.4);

      // 0.70 -> 1.00 : Reveal bottom rule
      tl.to(noteRef.current, {
        opacity: 1,
        y: 0,
        ease: "power2.out",
        duration: 0.2,
      }, 0.75);
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-04"
      ref={containerRef}
      className="trk03-pinned-section trk03-split-pinned"
      aria-label="Paragrafı İkiye Bölme Kuralı"
    >
      <div ref={stickyRef} className="trk03-sticky-viewport">
        <div className="trk03-container trk03-split-layout">
          {/* Eyebrow */}
          <div ref={eyebrowRef} className="trk03-eyebrow">
            <span>04 · PARAGRAFI İKİYE BÖLME</span>
          </div>

          {/* Section Heading */}
          <h2 ref={headingRef} className="trk03-section-heading">
            Düşünce yönünün <span className="trk03-accent-gold">değiştiği kırılma noktası.</span>
          </h2>

          <div className="trk03-split-stage">
            {/* Paragraph Block 1 (Tarihsel Köken ve Sanat) */}
            <div className="trk03-split-block-1">
              <p className="m-0">
                <span>(I) Fotoğraf, 19. yüzyılın ortalarında keşfedildiğinde resmi taklit eden bir teknik olarak görüldü. </span>
                <span>(II) Dönemin ressamları görüntünün mekanik yolla sabitlenmesini sanatın ölüm fermanı saydı. </span>
                <span>(III) Ancak zamanla fotoğraf, nesnel gerçeği aşarak sanatçının öznel bakışını yansıtan bağımsız bir dile dönüştü.</span>
              </p>
            </div>

            {/* GPU-Accelerated Split Indicator */}
            <div className="trk03-split-indicator-wrapper">
              <div ref={indicatorRef} className="trk03-split-indicator">
                II. PARAGRAF BURADAN BAŞLAR — Konu/Dönem Değişimi (Cümle IV)
              </div>
            </div>

            {/* Paragraph Block 2 (Dijital Çağ ve Günümüz) */}
            <div ref={block2Ref} className="trk03-split-block-2">
              <p className="m-0">
                <span>(IV) Günümüzde ise dijital teknolojiler ve akıllı telefonlar fotoğraf üretimini bambaşka bir evreye taşımıştır. </span>
                <span>(V) Her gün milyarlarca görsel üretilmekte ve anlık olarak sosyal platformlarda tüketilmektedir. </span>
                <span>(VI) Bu hızlı tüketim, fotoğrafın estetik derinliğini ve belge niteliğini tartışmaya açmaktadır.</span>
              </p>
            </div>

            {/* Bottom Note */}
            <div ref={noteRef} className="trk03-intruder-bridge-note">
              <strong className="trk03-accent-gold">Bölme Kuralı:</strong> Bir metin, yazarın konunun yeni bir boyutuna, yeni bir zamana ya da farklı bir bakış açısına geçtiği <strong>ilk cümleden (IV)</strong> itibaren iki ayrı paragrafa bölünür.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
