import type { ClassificationGroup } from "../types";

/** Bir `LessonSection` İÇİNE gömülür (kendi dış kartı yok) — kuralı somutlaştıran kanıt niteliğindedir. */
export function ClassificationGrid({ groups }: { groups: ClassificationGroup[] }) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <div key={group.groupTitle} className="flex flex-col gap-2">
          <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{group.groupTitle}</h3>
          <div className="grid grid-cols-3 gap-2">
            {group.cards.map((card) => (
              <div
                key={card.title}
                className="flex flex-col items-center gap-1.5 rounded-lg border border-border p-3 text-center"
              >
                {card.diagram}
                <span className="text-sm font-medium">{card.title}</span>
                <span className="text-xs text-muted-foreground">{card.description}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
