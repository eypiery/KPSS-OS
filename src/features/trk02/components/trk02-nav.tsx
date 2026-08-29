"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

interface Trk02NavProps {
  subjectHref: string;
  subjectLabel: string;
}

export function Trk02Nav({ subjectHref, subjectLabel }: Trk02NavProps) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const handleScroll = () => {
      const totalScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (totalScroll <= 0) {
        setProgress(0);
        return;
      }
      const current = window.scrollY;
      const pct = Math.min(100, Math.max(0, (current / totalScroll) * 100));
      setProgress(pct);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header className="trk02-nav" aria-label="Ders Gezinimi">
      <div className="trk02-nav-progress" aria-hidden="true">
        <div
          className="trk02-nav-progress-fill"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="trk02-nav-inner">
        <div className="trk02-nav-left">
          <Link href={subjectHref} className="trk02-nav-back" aria-label={`${subjectLabel} listesine dön`}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>{subjectLabel}</span>
          </Link>
          <span className="trk02-nav-sep">/</span>
          <span className="trk02-nav-title">TRK-02 · Cümlede Anlam</span>
        </div>

        <div className="trk02-nav-step">
          <span>{Math.round(progress)}%</span>
          <span className="trk02-nav-step-total"> TAMAMLANDI</span>
        </div>
      </div>
    </header>
  );
}
