import { ArrowDown } from "lucide-react";
import type { LessonSection as LessonSectionType } from "../types";
import {
  BadgeRow,
  BridgeBlock,
  ClassificationBlock,
  DiagramBlock,
  ExampleBox,
  MiniChallengeDisclosure,
  MiniConclusionStrip,
  MisconceptionBox,
  PredictPromptBox,
  RuleBox,
  WarningLine,
  WhyBox,
} from "./section-blocks";

/**
 * Tek bir "öğretim adımı". Dış kabuk (step rozeti, başlık, kart, bağlayıcı ok)
 * HER pattern'de aynıdır — yalnızca İÇERİK SIRASI `section.pattern`'e göre
 * değişir (görev talimatı #1: aynı şablon tekrar tekrar görünmesin, ama
 * #5: tüm sayfa tek bir tasarım dili kullansın — bu yüzden alt bloklar
 * `section-blocks.tsx`'ten AYNI stille tekrar kullanılır, yalnızca dizilişi
 * değişir). Bölümler eşit-ağırlıklı paralel kutular değil, DİKEY bir
 * zincirdir: `bridge` bir öncekine bağlar, `miniConclusion` bir sonrakinin
 * temelini kurar — bu ikisi her pattern'de değişmeden kalır.
 */
export function LessonSection({ section, isLast }: { section: LessonSectionType; isLast: boolean }) {
  const pattern = section.pattern ?? "rule-first";

  return (
    <div className="flex flex-col" data-lesson-section={section.step}>
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular-nums">
              {section.step}
            </span>
            <h2 className="font-heading text-base font-semibold">{section.title}</h2>
          </div>
          <BadgeRow badges={section.badges} />
        </div>

        <BridgeBlock text={section.bridge} />

        {pattern === "discovery" && (
          <>
            <DiagramBlock diagram={section.diagram} caption={section.diagramCaption} />
            {section.example && <PredictPromptBox prompt={section.example.prompt} />}
            <RuleBox label="İşte Kural" text={section.rule} />
            <WhyBox lines={section.why} />
            <ClassificationBlock groups={section.classificationGrid} />
            {section.example && <ExampleBox example={section.example} label="Doğrulama" />}
          </>
        )}

        {pattern === "misconception" && section.misconception && (
          <>
            <MisconceptionBox block={section.misconception} />
            <RuleBox label="Doğrusu" text={section.rule} />
            <WhyBox lines={section.why} />
            <DiagramBlock diagram={section.diagram} caption={section.diagramCaption} />
            <ClassificationBlock groups={section.classificationGrid} />
            {section.example && <ExampleBox example={section.example} />}
          </>
        )}

        {pattern === "worked-question" && section.example && (
          <>
            <ExampleBox example={section.example} label="KPSS Sorusu" />
            <RuleBox label="Genelleme" text={section.rule} />
            <WhyBox lines={section.why} />
            <DiagramBlock diagram={section.diagram} caption={section.diagramCaption} />
            <ClassificationBlock groups={section.classificationGrid} />
          </>
        )}

        {pattern === "rule-first" && (
          <>
            <RuleBox text={section.rule} />
            <WhyBox lines={section.why} />
            <DiagramBlock diagram={section.diagram} caption={section.diagramCaption} />
            <ClassificationBlock groups={section.classificationGrid} />
            {section.example && <ExampleBox example={section.example} />}
          </>
        )}

        <WarningLine warning={section.warning} />
        <MiniConclusionStrip text={section.miniConclusion} />
        <MiniChallengeDisclosure challenge={section.miniChallenge} />
      </div>

      {!isLast && (
        <div className="flex justify-center py-1.5">
          <ArrowDown className="size-4 text-muted-foreground" />
        </div>
      )}
    </div>
  );
}
