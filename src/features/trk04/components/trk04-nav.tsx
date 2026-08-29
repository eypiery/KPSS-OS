"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

interface Trk04NavProps {
  subjectHref?: string;
  subjectLabel?: string;
}

export function Trk04Nav({
  subjectHref = "/notlar/turkce",
  subjectLabel = "Türkçe",
}: Trk04NavProps) {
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
    <header className="trk04-nav" aria-label="TRK-04 Gezinim ve İlerleme Çubuğu">
      {/* Realtime Scrub Progress Fill Line */}
      <div className="trk04-nav-progress">
        <div
          className="trk04-nav-progress-fill"
          style={{ width: `${scrollProgress}%` }}
        />
      </div>

      <div className="trk04-nav-inner">
        <div className="trk04-nav-left">
          <Link href={subjectHref} className="trk04-nav-back">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>{subjectLabel}</span>
          </Link>
          <span className="trk04-nav-sep">/</span>
          <span className="trk04-nav-title">TRK-04 · Sözel Mantık</span>
        </div>

        <div className="trk04-nav-step">
          <span>Faz 1 — Anlam Gücü</span>
        </div>
      </div>
    </header>
  );
}
