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
    <div className="flex flex-1 flex-col items-center justify-center p-4 md:p-8 text-center max-w-3xl mx-auto my-auto animate-in fade-in-50 duration-300">
      {/* Icon Badge */}
      <div className="relative mb-5 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-b from-[color-mix(in_srgb,var(--section-accent)_25%,var(--app-surface))] to-[var(--app-surface)] text-[var(--section-accent)] shadow-md ring-1 ring-[color-mix(in_srgb,var(--section-accent)_35%,transparent)]">
        <Sparkles className="size-7" aria-hidden="true" />
        <span className="absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full bg-[var(--spectrum-emerald)] ring-2 ring-background">
          <span className="size-1.5 rounded-full bg-white animate-pulse" />
        </span>
      </div>

      {/* Headline & Copy */}
      <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">
        Bugün neye odaklanalım?
      </h1>
      <p className="mt-2 text-xs md:text-sm text-muted-foreground max-w-lg leading-relaxed">
        Çalışma geçmişini, denemelerini, tekrarlarını ve zayıf konularını kullanarak sana özel öneriler oluşturabilirim.
      </p>

      {/* Quick start prompt cards */}
      <div className="mt-8 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-left">
        {PROMPT_SUGGESTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectPrompt(item.prompt)}
              className="group relative flex flex-col justify-between rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)]/80 p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--section-accent)]/50 hover:bg-[var(--app-surface)] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--section-accent)]"
              aria-label={`Öneri soru seç: ${item.title}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_srgb,var(--section-accent)_12%,var(--app-surface))] text-[var(--section-accent)] group-hover:scale-105 transition-transform">
                  <Icon className="size-4" aria-hidden="true" />
                </div>
                <span className="rounded-full bg-[var(--app-surface-subtle)] px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {item.badge}
                </span>
              </div>
              <div className="mt-3">
                <h3 className="text-xs font-semibold text-foreground group-hover:text-[var(--section-accent)] transition-colors line-clamp-1">
                  {item.title}
                </h3>
                <p className="mt-1 text-[11px] text-muted-foreground/80 leading-relaxed line-clamp-2">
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
