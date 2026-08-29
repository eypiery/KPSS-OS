"use client";

import { useEffect } from "react";
import type { Trk03Content } from "../trk03-data";
import { Trk03Nav } from "@/features/trk03/components/trk03-nav";
import { Scene01Hero } from "@/features/trk03/components/scene-01-hero";
import { Scene02Triad } from "@/features/trk03/components/scene-02-triad";
import { Scene03Intruder } from "@/features/trk03/components/scene-03-intruder";
import { Scene04Split } from "@/features/trk03/components/scene-04-split";
import { Scene05Order } from "@/features/trk03/components/scene-05-order";
import { Scene06Narrative } from "@/features/trk03/components/scene-06-narrative";
import { Scene07ExamTraps } from "@/features/trk03/components/scene-07-exam-traps";
import { Scene08Recall } from "@/features/trk03/components/scene-08-recall";

import "@/features/trk03/trk03.css";

export interface Trk03ExperienceProps {
  content: Trk03Content;
  subjectHref?: string;
  subjectLabel?: string;
  next?: { href: string; title: string } | null;
}

export function Trk03Experience({
  content,
  subjectHref = "/notlar/turkce",
  subjectLabel = "Türkçe",
  next = null,
}: Trk03ExperienceProps) {
  useEffect(() => {
    // Scroll to top on fresh mount
    if (typeof window !== "undefined") {
      window.scrollTo(0, 0);
    }
  }, []);

  return (
    <div className="trk03-root">
      {/* Immersive Navigation Header with progress */}
      <Trk03Nav subjectHref={subjectHref} subjectLabel={subjectLabel} />

      {/* Main Flow: 8 Distinct Storytelling & Learning Scenes */}
      <main id="trk03-main-content">
        {/* Scene 01: Hero - Düşüncenin Omurgası (Paragraph De-emphasis) */}
        <Scene01Hero />

        {/* Scene 02: Kapsam ve Yargı (Konu vs Ana Düşünce vs Başlık) */}
        <Scene02Triad />

        {/* Scene 03: Akışı Bozan Cümle (Düşünce Hattından Kopuş) */}
        <Scene03Intruder />

        {/* Scene 04: Paragrafı İkiye Bölme (Düşünce Yönünün Değişimi) */}
        <Scene04Split />

        {/* Scene 05: Sıralama ve Giriş Cümlesi Kilidi */}
        <Scene05Order />

        {/* Scene 06: Anlatım Biçimleri ve Geliştirme Yolları */}
        <Scene06Narrative />

        {/* Scene 07: Sınav Tuzakları (Strikethrough Çıkarım Çizgisi) */}
        <Scene07ExamTraps />

        {/* Scene 08: Aktif Hatırlama & Pekiştirme (10 Workbook Kartı) */}
        <Scene08Recall
          cards={content.workbook}
          subjectHref={subjectHref}
          subjectLabel={subjectLabel}
          next={next}
        />
      </main>
    </div>
  );
}
