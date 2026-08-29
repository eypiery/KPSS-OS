"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

interface Trk01NavProps {
  subjectHref: string;
  subjectLabel: string;
  scrollProgress: number;
  activeSceneNumber: number;
}

export function Trk01Nav({
  subjectHref,
  subjectLabel,
  scrollProgress,
  activeSceneNumber,
}: Trk01NavProps) {
  return (
    <header className="trk-nav" aria-label="Sayfa Gezintisi">
      {/* Top Hairline Progress */}
      <div
        className="trk-nav-progress"
        role="progressbar"
        aria-valuenow={Math.round(scrollProgress)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="trk-nav-progress-fill"
          style={{ width: `${Math.max(1, scrollProgress)}%` }}
        />
      </div>

      <div className="trk-nav-inner">
        {/* Left: Back Link & Subject */}
        <div className="trk-nav-left">
          <Link href={subjectHref} className="trk-nav-back">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>{subjectLabel}</span>
          </Link>
          <span className="trk-nav-sep" aria-hidden="true">/</span>
          <span className="trk-nav-title">TRK-01 · Sözcükte Anlam</span>
        </div>

        {/* Right: Scene Counter */}
        <div className="trk-nav-right">
          <span className="trk-nav-step tabular-nums">
            0{activeSceneNumber} <span className="trk-nav-step-total">/ 08</span>
          </span>
        </div>
      </div>
    </header>
  );
}
