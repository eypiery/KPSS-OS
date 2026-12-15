import { CornerDownRight, Lightbulb } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ClassificationGrid } from "./classification-grid";
import type {
  ClassificationGroup,
  MiniChallenge,
  MiniExample,
  MisconceptionBlock,
  SectionBadge,
  SectionWarning,
} from "../types";

/**
 * Bir `LessonSection`'ın tekrar kullanılan ALT parçaları. `lesson-section.tsx`
 * bunları `pattern`'e göre farklı SIRADA dizer; her parça kendi görsel
 * dilini (renk/tipografi) her yerde AYNI tutar — böylece bölümler farklı
 * hissetse de sayfa tek bir tasarım dili kullanır (görev talimatı #5).
 */

const BADGE_LABEL: Record<SectionBadge, string> = {
  "kpss-sik": "🔥 KPSS'de Çok Sorulur",
  "temel-kural": "⭐ Temel Kural",
  "en-cok-karistirilan": "⚠️ En Çok Karıştırılan",
  "ezber-mantik": "🧠 Ezberleme Değil, Anla",
};

export function BadgeRow({ badges }: { badges?: SectionBadge[] }) {
  if (!badges || badges.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {badges.map((b) => (
        <Badge key={b} variant="outline" className="text-[11px] font-normal text-muted-foreground">
          {BADGE_LABEL[b]}
        </Badge>
      ))}
    </div>
  );
}

export function BridgeBlock({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div className="flex items-start gap-1.5 border-l-2 border-primary/40 pl-2.5">
      <CornerDownRight className="mt-0.5 size-3.5 shrink-0 text-primary/60" />
      <p className="text-sm text-foreground/80">{text}</p>
    </div>
  );
}

export function RuleBox({ label = "Kural", text }: { label?: string; text: string }) {
  return (
    <div className="rounded-lg border border-info/30 bg-info/10 p-3">
      <span className="text-xs font-semibold tracking-wide text-info uppercase">{label}</span>
      <p className="mt-1 text-sm leading-relaxed font-medium">{text}</p>
    </div>
  );
}

export function WhyBox({ lines }: { lines: string[] }) {
  return (
    <div className="rounded-lg border border-[color-mix(in_srgb,var(--spectrum-indigo)_30%,transparent)] bg-[color-mix(in_srgb,var(--spectrum-indigo)_8%,var(--card))] p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[var(--spectrum-indigo)] uppercase">
        <Lightbulb className="size-3.5" aria-hidden="true" />
        Neden?
      </div>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {lines.map((line) => (
          <li key={line} className="flex items-start gap-1.5 text-sm leading-snug text-foreground">
            <span className="mt-0.5 shrink-0 text-[var(--spectrum-indigo)]" aria-hidden="true">→</span>
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DiagramBlock({ diagram, caption }: { diagram: React.ReactNode; caption?: string }) {
  return (
    <div className="group flex flex-col items-center gap-2 py-1">
      {diagram}
      {caption && <p className="max-w-md text-center text-xs text-muted-foreground">{caption}</p>}
    </div>
  );
}

export function ClassificationBlock({ groups }: { groups?: ClassificationGroup[] }) {
  if (!groups) return null;
  return <ClassificationGrid groups={groups} />;
}

export function ExampleBox({ example, label = "Örnek" }: { example: MiniExample; label?: string }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</span>
      <p className="mt-1 text-sm font-medium">{example.prompt}</p>
      <div className="mt-2 flex flex-col gap-0.5 border-l-2 border-border pl-3 font-mono text-sm text-muted-foreground">
        {example.solutionLines.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </div>
      <div className="mt-2 inline-block rounded-md bg-success/10 px-2 py-1 text-sm font-semibold text-success">
        {example.answer}
      </div>
    </div>
  );
}

/** "discovery" pattern'de: cevap gösterilmeden ÖNCE yalnızca soru — tahmin ettirir. */
export function PredictPromptBox({ prompt }: { prompt: string }) {
  return (
    <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
      <span className="text-xs font-semibold tracking-wide text-primary uppercase">Önce Tahmin Et</span>
      <p className="mt-1 text-sm font-medium">{prompt}</p>
    </div>
  );
}

/** "misconception" pattern'in kalbi: makul ama yanlış cevap → neden yanlış. */
export function MisconceptionBox({ block }: { block: MisconceptionBlock }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-lg border border-danger/30 bg-danger/10 p-3">
        <span className="text-xs font-semibold tracking-wide text-danger uppercase">Sık Verilen (Yanlış) Cevap</span>
        <p className="mt-1 text-sm">{block.wrongAnswer}</p>
      </div>
      <div className="rounded-lg border border-[color-mix(in_srgb,var(--spectrum-indigo)_30%,transparent)] bg-[color-mix(in_srgb,var(--spectrum-indigo)_8%,var(--card))] p-3">
        <span className="text-xs font-semibold tracking-wide text-[var(--spectrum-indigo)] uppercase">Neden Yanlış?</span>
        <p className="mt-1 text-sm leading-snug">{block.whyWrong}</p>
      </div>
    </div>
  );
}

export function WarningLine({ warning }: { warning?: SectionWarning }) {
  if (!warning) return null;
  const style =
    warning.color === "red"
      ? "border-danger/40 bg-danger/10 text-danger"
      : "border-[color-mix(in_srgb,var(--spectrum-indigo)_40%,transparent)] bg-[color-mix(in_srgb,var(--spectrum-indigo)_10%,var(--card))] text-[var(--spectrum-indigo)]";
  return <div className={`rounded-lg border px-3 py-2 text-sm ${style}`}>{warning.text}</div>;
}

export function MiniConclusionStrip({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-1.5 rounded-lg border border-success/30 bg-success/10 px-3 py-2">
      <span className="mt-0.5 shrink-0 text-success" aria-hidden="true">✓</span>
      <p className="text-sm font-medium text-success">{text}</p>
    </div>
  );
}

/** Bölüm sonu — tek, çok kısa soru; native disclosure (sıfır client JS). */
export function MiniChallengeDisclosure({ challenge }: { challenge?: MiniChallenge }) {
  if (!challenge) return null;
  return (
    <details className="group/challenge rounded-lg border border-border p-3">
      <summary className="flex min-h-9 cursor-pointer list-none items-start gap-1.5 rounded-md text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        <span className="shrink-0" aria-hidden="true">💭</span>
        {challenge.question}
      </summary>
      <div className="mt-2 border-t border-border pt-2 text-sm text-muted-foreground">
        <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Cevap</span>
        <p className="mt-1 text-foreground">{challenge.answer}</p>
      </div>
    </details>
  );
}
