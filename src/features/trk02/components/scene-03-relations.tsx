"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene03Relations() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);

  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stageBoxRef = useRef<HTMLDivElement>(null);

  const phase1Ref = useRef<HTMLDivElement>(null);
  const phase2Ref = useRef<HTMLDivElement>(null);
  const phase3Ref = useRef<HTMLDivElement>(null);
  const phase4Ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    gsap.registerPlugin(ScrollTrigger);

    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) return;

    const ctx = gsap.context(() => {
      // 1. Entrance animation (Sequential slide from left)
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
        { opacity: 0, x: -25 },
        { opacity: 1, x: 0, ease: "power2.out" }
      );

      entranceTl.fromTo(
        headingRef.current,
        { opacity: 0, x: -35 },
        { opacity: 1, x: 0, ease: "power2.out" },
        0.1
      );

      entranceTl.fromTo(
        stageBoxRef.current,
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, ease: "power2.out" },
        0.2
      );

      // 2. Main 4-phase Pinned Scrubbed Timeline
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
      gsap.set(phase1Ref.current, { opacity: 1, y: 0, pointerEvents: "auto" });
      gsap.set(phase2Ref.current, { opacity: 0, y: 35, pointerEvents: "none" });
      gsap.set(phase3Ref.current, { opacity: 0, y: 35, pointerEvents: "none" });
      gsap.set(phase4Ref.current, { opacity: 0, y: 35, pointerEvents: "none" });

      // Phase 1 -> Phase 2 (Neden -> Amaç)
      tl.to(phase1Ref.current, {
        opacity: 0,
        y: -35,
        pointerEvents: "none",
        ease: "power2.inOut",
        duration: 0.18,
      }, 0.24);

      tl.to(phase2Ref.current, {
        opacity: 1,
        y: 0,
        pointerEvents: "auto",
        ease: "power2.out",
        duration: 0.2,
      }, 0.32);

      // Phase 2 -> Phase 3 (Amaç -> Koşul)
      tl.to(phase2Ref.current, {
        opacity: 0,
        y: -35,
        pointerEvents: "none",
        ease: "power2.inOut",
        duration: 0.18,
      }, 0.52);

      tl.to(phase3Ref.current, {
        opacity: 1,
        y: 0,
        pointerEvents: "auto",
        ease: "power2.out",
        duration: 0.2,
      }, 0.60);

      // Phase 3 -> Phase 4 (Koşul -> Karşılaştırma)
      tl.to(phase3Ref.current, {
        opacity: 0,
        y: -35,
        pointerEvents: "none",
        ease: "power2.inOut",
        duration: 0.18,
      }, 0.78);

      tl.to(phase4Ref.current, {
        opacity: 1,
        y: 0,
        pointerEvents: "auto",
        ease: "power2.out",
        duration: 0.2,
      }, 0.86);
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="scene-03"
      ref={containerRef}
      className="trk02-pinned-section trk02-relations-pinned"
      aria-label="Cümleler Arası Anlam İlişkileri"
    >
      <div ref={stickyRef} className="trk02-sticky-viewport">
        <div className="trk02-container trk02-rel-layout">
          {/* Eyebrow */}
          <div ref={eyebrowRef} className="trk02-eyebrow">
            <span>03 · ANLAM İLİŞKİLERİ MATRİSİ</span>
          </div>

          <h2 ref={headingRef} className="trk02-section-heading">
            Hangi bağlaç, hangi ilişkiyi kuruyor?
          </h2>

          {/* Morphing Stage */}
          <div ref={stageBoxRef} className="trk02-rel-interactive-stage">
            {/* Phase 1: Neden-Sonuç */}
            <div ref={phase1Ref} className="trk02-rel-phase">
              <div className="trk02-rel-meta">
                <span className="trk02-rel-tag">01 · NEDEN-SONUÇ İLİŞKİSİ</span>
                <span className="trk02-rel-cue">İpucu: -dığı için, -den dolayı</span>
              </div>
              <blockquote className="trk02-rel-sentence">
                &ldquo;Yağmur yağdığı için maç ertelendi.&rdquo;
              </blockquote>
              <p className="trk02-rel-explain">
                Neden (yağmurun yağması) zaten gerçekleşmiş somut bir durumdur; sonuca doğrudan yol açmıştır.
              </p>
              <span className="trk02-rel-status-badge status-realized">
                Neden Gerçekleşti
              </span>
            </div>

            {/* Phase 2: Amaç-Sonuç */}
            <div ref={phase2Ref} className="trk02-rel-phase">
              <div className="trk02-rel-meta">
                <span className="trk02-rel-tag">02 · AMAÇ-SONUÇ İLİŞKİSİ</span>
                <span className="trk02-rel-cue">İpucu: -mek için, -mek amacıyla</span>
              </div>
              <blockquote className="trk02-rel-sentence trk02-accent-text">
                &ldquo;Sınavı kazanmak için çok çalıştı.&rdquo;
              </blockquote>
              <p className="trk02-rel-explain">
                Amaç (sınavı kazanmak) henüz gerçekleşmemiştir; bir gaye ve hedeftir. Kazanıp kazanmadığı belirsizdir.
              </p>
              <span className="trk02-rel-status-badge status-goal">
                Amaç Henüz Olmadı (Hedef)
              </span>
            </div>

            {/* Phase 3: Koşul (Şart) */}
            <div ref={phase3Ref} className="trk02-rel-phase">
              <div className="trk02-rel-meta">
                <span className="trk02-rel-tag">03 · KOŞUL (ŞART) İLİŞKİSİ</span>
                <span className="trk02-rel-cue">İpucu: -se / -sa, -dıkça, -mek şartıyla</span>
              </div>
              <blockquote className="trk02-rel-sentence trk02-accent-warm">
                &ldquo;Erken kalkarsan ilk trene yetişirsin.&rdquo;
              </blockquote>
              <p className="trk02-rel-explain">
                Sonucun (trene yetişme) gerçekleşmesi bir ön şartın (erken kalkma) sağlanmasına bağlanmıştır.
              </p>
              <span className="trk02-rel-status-badge status-condition">
                Şart Sağlanmalı
              </span>
            </div>

            {/* Phase 4: Karşılaştırma */}
            <div ref={phase4Ref} className="trk02-rel-phase">
              <div className="trk02-rel-meta">
                <span className="trk02-rel-tag">04 · KARŞILAŞTIRMA İLİŞKİSİ</span>
                <span className="trk02-rel-cue">İpucu: daha, en, göre, kadar</span>
              </div>
              <blockquote className="trk02-rel-sentence" style={{ color: "var(--trk02-cobalt)" }}>
                &ldquo;Bu yılki buğday verimi geçen yıla göre daha yüksekti.&rdquo;
              </blockquote>
              <p className="trk02-rel-explain">
                İki durum ya da varlık verim yönünden birbirine göre derecelendirilerek kıyaslanmıştır.
              </p>
              <span className="trk02-rel-status-badge status-comparison">
                İki Öge Kıyaslandı
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
