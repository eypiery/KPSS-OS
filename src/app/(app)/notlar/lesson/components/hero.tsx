import { Badge } from "@/components/ui/badge";
import type { LessonHero } from "../types";

const IMPORTANCE_STYLE: Record<LessonHero["importance"], string> = {
  Yüksek: "border-danger/40 bg-danger/10 text-danger",
  Orta: "border-warning/40 bg-warning/10 text-warning",
  Düşük: "border-border text-muted-foreground",
};

export function Hero({ hero }: { hero: LessonHero }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-heading text-2xl font-semibold">{hero.title}</h1>
        <Badge variant="outline" className={IMPORTANCE_STYLE[hero.importance]}>
          KPSS Önemi: {hero.importance}
        </Badge>
      </div>
      <p className="text-sm text-muted-foreground">{hero.oneLiner}</p>
    </div>
  );
}
