"use client";

import Link from "next/link";
import { ChevronLeft, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { GameCatalog } from "../../scope";
import type { RunScope } from "../../engine/types";
import { RUN_LENGTH } from "../../engine/types";
import { ScopePicker } from "./scope-picker";

type StartScreenProps = {
  catalog: GameCatalog | null;
  scope: RunScope;
  scopeItemCount: number;
  loading: boolean;
  error: string | null;
  onScopeChange: (scope: RunScope) => void;
  onStart: () => void;
};

/**
 * Başlangıç ekranı — turun "nefes alma" anı.
 *
 * Bilerek küçük ve tek eylemli: beklenti duygusu (anticipation) oyunun
 * parçasıdır, ama bu bir ayar paneli değildir. Kapsam altta durur; oyuncu
 * hiçbir şeye dokunmadan Enter'a basıp başlayabilir.
 */
export function StartScreen({
  catalog,
  scope,
  scopeItemCount,
  loading,
  error,
  onScopeChange,
  onStart,
}: StartScreenProps) {
  const canStart = catalog !== null && scopeItemCount >= RUN_LENGTH && !loading;

  return (
    <div className="oyun-shell oyun-stage">
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-4">
          <Link
            href="/oyun"
            className="-ml-1 inline-flex min-h-10 w-fit items-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--oyun-accent)] sm:min-h-9"
          >
            <ChevronLeft className="size-3.5" aria-hidden />
            Oyun Merkezi
          </Link>

          {/* `max-w-*` eklenmez: `.oyun-prompt` katmansız `max-width`i zaten
              Tailwind yardımcısını ezerdi (bkz. `.oyun-track-mobile` notu). */}
          <h1 className="oyun-prompt">Hızlı Tur</h1>
          <p className="max-w-lg text-sm leading-6 text-muted-foreground">
            {RUN_LENGTH} soru, tek oturuş. Üst üste doğru bildikçe seri büyür; seri büyüdükçe her doğru daha çok
            puan getirir. Yanıldığında seri sıfırlanır ve konunun kendi açıklaması karşına çıkar.
          </p>

          <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <div className="flex items-baseline gap-2">
              <dt className="text-muted-foreground">Kapsam</dt>
              <dd className="font-semibold">{scopeLabel(catalog, scope)}</dd>
            </div>
            <div className="flex items-baseline gap-2">
              <dt className="text-muted-foreground">Havuz</dt>
              <dd className="font-semibold tabular-nums">{scopeItemCount} soru</dd>
            </div>
            <div className="flex items-baseline gap-2">
              <dt className="text-muted-foreground">Süre</dt>
              <dd className="font-semibold tabular-nums">~3 dakika</dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-col gap-3">
          <Button
            size="lg"
            onClick={onStart}
            disabled={!canStart}
            data-primary-action
            className="min-h-12 w-fit px-6 text-base"
          >
            <Play className="size-4" aria-hidden />
            {loading ? "Tur hazırlanıyor…" : "Başla"}
          </Button>

          <p className="text-xs leading-6 text-muted-foreground">
            Klavye: <span className="oyun-key oyun-key-inline mx-0.5">Enter</span> başlat ·{" "}
            <span className="oyun-key oyun-key-inline mx-0.5">1</span>–
            <span className="oyun-key oyun-key-inline mx-0.5">4</span> şık seç ·{" "}
            <span className="oyun-key oyun-key-inline mx-0.5">Esc</span> çık
          </p>

          {error && (
            <p role="alert" className="text-sm font-medium text-[var(--oyun-wrong-ink)]">
              {error}
            </p>
          )}
          {!error && !catalog && (
            <p role="status" className="text-sm text-muted-foreground">
              İçerik servisine şu an ulaşılamıyor, bu yüzden yeni tur başlatılamıyor. Çalışma notların ve
              programın etkilenmedi.
            </p>
          )}
          {!error && catalog && scopeItemCount < RUN_LENGTH && (
            <p role="status" className="text-sm text-muted-foreground">
              Bu kapsamda bir tur için yeterli soru yok ({scopeItemCount}/{RUN_LENGTH}). Daha geniş bir kapsam seç.
            </p>
          )}
        </div>

        <div className="border-t border-[var(--oyun-line)] pt-6">
          <ScopePicker catalog={catalog} scope={scope} onChange={onScopeChange} disabled={loading} />
        </div>
      </div>
    </div>
  );
}

function scopeLabel(catalog: GameCatalog | null, scope: RunScope): string {
  if (!catalog || scope.mode === "karisik") return "Karışık";
  const subject = catalog.subjects.find((entry) => entry.slug === scope.subjectSlug);
  if (!subject) return "Karışık";
  if (scope.mode === "ders") return subject.label;
  return subject.topics.find((topic) => topic.slug === scope.topicSlug)?.title ?? subject.label;
}
