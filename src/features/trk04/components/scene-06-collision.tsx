"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function Scene06Collision() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);

  const eyebrowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const slot1Ref = useRef<HTMLDivElement>(null);
  const slot2Ref = useRef<HTMLDivElement>(null);
  const slot3Ref = useRef<HTMLDivElement>(null);
  const slot4Ref = useRef<HTMLDivElement>(null);
  const slot5Ref = useRef<HTMLDivElement>(null);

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

      // 2. Main Pinned Scrubbed Constraint Collision Timeline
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
      gsap.set([slot2Ref.current, slot4Ref.current], { opacity: 1 });
      gsap.set([slot1Ref.current, slot5Ref.current], { opacity: 0.4 });
      gsap.set(noteRef.current, { opacity: 0, y: 15 });

      // 0.35 -> 0.70 : Rule applies (Slots 2 & 4 eliminated with rose strike)
      tl.to([slot2Ref.current, slot4Ref.current], {
        opacity: 0.3,
        borderColor: "rgba(244, 63, 94, 0.4)",
        backgroundColor: "rgba(244, 63, 94, 0.06)",
        duration: 0.25,
      }, 0.3);

      tl.to([slot1Ref.current, slot5Ref.current], {
        opacity: 1,
        borderColor: "rgba(52, 211, 153, 0.4)",
        backgroundColor: "rgba(52, 211, 153, 0.08)",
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
      id="scene-06"
      ref={containerRef}
      className="trk04-pinned-section trk04-collision-pinned"
      aria-label="Olumsuz İpuçları ve Çelişki Testi"
    >
      <div ref={stickyRef} className="trk04-sticky-viewport">
        <div className="trk04-container trk04-collision-layout">
          {/* Eyebrow */}
          <div ref={eyebrowRef} className="trk04-eyebrow">
            <span>06 · OLUMSUZ İPUÇLARI VE ELEME GÜCÜ</span>
          </div>

          {/* Section Heading */}
          <h2 ref={headingRef} className="trk04-section-heading">
            Olumsuz kural yerleştirmez, <span className="trk04-accent-rose">imkânsızı eler.</span>
          </h2>

          <div className="trk04-collision-stage">
            <div className="trk04-collision-block">
              <blockquote className="trk04-collision-quote">
                &ldquo;Ahmet, Burak&apos;ın hemen yanında oturmamaktadır.&rdquo;
              </blockquote>

              {/* Slots Rail */}
              <div className="trk04-slots-track">
                <div ref={slot1Ref} className="trk04-slot-cell">
                  <span className="trk04-slot-num">SLOT 01</span>
                  <span className="trk04-slot-occupant trk04-accent-emerald">Ahmet?</span>
                </div>

                <div ref={slot2Ref} className="trk04-slot-cell">
                  <span className="trk04-slot-num">SLOT 02</span>
                  <span className="trk04-slot-occupant trk04-accent-rose">✗</span>
                </div>

                <div ref={slot3Ref} className="trk04-slot-cell locked">
                  <span className="trk04-slot-num">SLOT 03</span>
                  <span className="trk04-slot-occupant trk04-accent-emerald">BURAK</span>
                </div>

                <div ref={slot4Ref} className="trk04-slot-cell">
                  <span className="trk04-slot-num">SLOT 04</span>
                  <span className="trk04-slot-occupant trk04-accent-rose">✗</span>
                </div>

                <div ref={slot5Ref} className="trk04-slot-cell">
                  <span className="trk04-slot-num">SLOT 05</span>
                  <span className="trk04-slot-occupant trk04-accent-emerald">Ahmet?</span>
                </div>
              </div>

              {/* Bottom Rule */}
              <div ref={noteRef} className="trk04-intruder-bridge-note">
                <strong className="trk04-accent-rose">Eleme İlkesi:</strong> Burak 3. slotta olduğunda komşuları (Slot 2 ve 4) olumsuz kural gereği kapatılır.
                Ahmet için geriye yalnızca <strong>Slot 1 veya Slot 5</strong> olasılıkları kalır.
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
