"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

interface Trk03NavProps {
  subjectHref?: string;
  subjectLabel?: string;
}

export function Trk03Nav({
  subjectHref = "/notlar/turkce",
  subjectLabel = "Türkçe",
}: Trk03NavProps) {
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    const handleScroll = () => {
      const totalScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (totalScroll <= 0) {
        setScrollProgress(0);
        return;
      }
      const current = window.scrollY;
      const progress = Math.min(100, Math.max(0, (current / totalScroll) * 100));
      setScrollProgress(progress);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();

    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header className="trk03-nav" aria-label="TRK-03 Gezinim ve İlerleme Çubuğu">
      {/* Realtime Scrub Progress Fill Line */}
      <div className="trk03-nav-progress">
        <div
          className="trk03-nav-progress-fill"
          style={{ width: `${scrollProgress}%` }}
        />
      </div>

      <div className="trk03-nav-inner">
        <div className="trk03-nav-left">
          <Link href={subjectHref} className="trk03-nav-back">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>{subjectLabel}</span>
          </Link>
          <span className="trk03-nav-sep">/</span>
          <span className="trk03-nav-title">TRK-03 · Paragraf</span>
        </div>

        <div className="trk03-nav-step">
          <span>Faz 1 — Anlam Gücü</span>
        </div>
      </div>
    </header>
  );
}
