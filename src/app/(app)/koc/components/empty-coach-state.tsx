"use client";

import {
  Sparkles,
  CalendarCheck,
  Target,
  LineChart,
  RotateCcw,
  Compass,
} from "lucide-react";

type EmptyCoachStateProps = {
  onSelectPrompt: (promptText: string) => void;
};

const PROMPT_SUGGESTIONS = [
  {
    id: "daily-focus",
    title: "Bugün ne çalışmalıyım?",
    description: "Günün programı ve acil tekrarlarına göre net bir çalışma akışı çıkar.",
    icon: Compass,
    prompt: "Bugünkü ders programıma, bekleyen tekrarlarıma ve çalışma hedeflerime göre bugün neye odaklanmalıyım?",
    badge: "Günlük Odak",
  },
  {
    id: "weak-topics",
    title: "Zayıf konularımı analiz et",
    description: "En çok yanlış yaptığın ders ve konuları incele, çözüm stratejisi öner.",
    icon: Target,
    prompt: "Yanlış defterimdeki ve denemelerimdeki zayıf konularımı analiz edip bana öncelikli bir toparlanma planı çıkarır mısın?",
    badge: "Kritik Eksikler",
  },
  {
    id: "weekly-plan",
    title: "Bu haftayı benim için planla",
    description: "Sınava kalan gün sayısını ve eksiklerini dikkate alarak haftalık plan hazırla.",
    icon: CalendarCheck,
    prompt: "Sınav takvimimi ve mevcut çalışma hızımı göz önünde bulundurarak bu haftalık dengeli bir çalışma takvimi önerir misin?",
    badge: "Strateji",
  },
  {
    id: "exam-review",
    title: "Son denemelerimi değerlendir",
    description: "Deneme net trendlerini incele, düşüş veya dalgalanma olan branşları tespit et.",
    icon: LineChart,
    prompt: "Son girdiğim denemelerdeki netlerimi ve branş dağılımlarımı değerlendirip nerede puan kaybettiğimi söyler misin?",
    badge: "Deneme Analizi",
  },
  {
    id: "review-backlog",
    title: "Tekrar kuyruğumu nasıl eritmeliyim?",
    description: "Aralıklı tekrar (Spaced Repetition) kuyruğundaki konuları önceliklendir.",
    icon: RotateCcw,
    prompt: "Spaced Repetition tekrar kuyruğumda biriken konuları verimli şekilde eritmek için nasıl bir sıra izlemeliyim?",
    badge: "Hafıza & Tekrar",
  },
];

export function EmptyCoachState({ onSelectPrompt }: EmptyCoachStateProps) {
  return (
    <div className="mx-auto my-auto flex max-w-3xl flex-1 flex-col items-center justify-center p-4 text-center md:p-8">
      {/* Icon Badge */}
      <div className="mb-4 flex size-12 items-center justify-center rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] text-[var(--section-accent)]">
        <Sparkles className="size-6" aria-hidden="true" />
      </div>

      {/* Headline & Copy */}
      <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground md:text-2xl">
        Bugün neye odaklanalım?
      </h2>
      <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground">
        Çalışma geçmişini, denemelerini, tekrarlarını ve zayıf konularını kullanarak sana özel öneriler oluşturabilirim.
      </p>

      {/* Quick start prompt cards */}
      <div className="mt-7 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2 lg:grid-cols-3">
        {PROMPT_SUGGESTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectPrompt(item.prompt)}
              className="group relative flex min-h-[44px] flex-col justify-between rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-4 text-left transition-colors duration-150 hover:border-[var(--section-accent)] hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
              aria-label={`Öneri soru seç: ${item.title}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[var(--app-soft-line)] bg-[var(--app-surface-strong)] text-[var(--section-accent)]">
                  <Icon className="size-4" aria-hidden="true" />
                </div>
                <span className="rounded-md bg-[var(--app-surface-subtle)] px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {item.badge}
                </span>
              </div>
              <div className="mt-3">
                <h3 className="font-heading text-sm font-semibold text-foreground transition-colors group-hover:text-[var(--section-accent)]">
                  {item.title}
                </h3>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
