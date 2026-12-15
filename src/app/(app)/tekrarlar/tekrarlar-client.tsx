"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Play, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { submitReview } from "@/actions/sr";
import type { ReviewResult } from "@/domain/sr";
import type { TekrarQueueItem } from "./data";

const RESULT_LABELS: Record<ReviewResult, string> = {
  unuttum: "Unuttum",
  kismen: "Kısmen",
  hatirladim: "Hatırladım",
};

const RESULT_KEYS: Record<string, ReviewResult> = { "1": "unuttum", "2": "kismen", "3": "hatirladim" };
const RESULT_SHORTCUTS: Record<ReviewResult, string> = {
  unuttum: "1",
  kismen: "2",
  hatirladim: "3",
};

function ReviewCard({
  item,
  index,
  total,
  onResult,
}: {
  item: TekrarQueueItem;
  index: number;
  total: number;
  onResult: (result: ReviewResult) => void;
}) {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    setRevealed(false);
  }, [item.id]);

  useEffect(() => {
    function handleKeydown(e: KeyboardEvent) {
      if (e.code === "Space" && !revealed) {
        e.preventDefault();
        setRevealed(true);
        return;
      }
      if (revealed) {
        const result = RESULT_KEYS[e.key];
        if (result) onResult(result);
      }
    }
    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [revealed, onResult]);

  const progressPct = total > 0 ? Math.round(((index + 1) / total) * 100) : 0;

  return (
    <div key={item.id} className="flex w-full max-w-lg flex-col items-center gap-6">
      <div className="flex w-full flex-col gap-2">
        <div className="flex items-center justify-between text-xs font-medium text-muted-foreground tabular-nums">
          <span>Aktif tekrar</span>
          <span>
            {index + 1} / {total}
          </span>
        </div>
        <Progress value={progressPct} aria-label="Tekrar oturumu ilerlemesi" />
      </div>

      <Card
        className="flex min-h-72 w-full items-center justify-center border-t-2 border-t-[var(--section-accent)] bg-[var(--app-surface)] p-6 text-center shadow-[var(--app-shadow)] sm:p-8"
      >
        <CardContent className="flex w-full flex-col items-center gap-4">
          {revealed ? (
            <>
              <Badge variant="outline" className="tabular-nums">
                Adım {item.currentStep}
              </Badge>
              <p className="break-words font-heading text-xl font-semibold text-foreground sm:text-2xl">
                {item.label}
              </p>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="flex min-h-48 w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--app-line)] bg-[var(--app-surface-subtle)] px-6 py-8 text-sm font-medium text-muted-foreground outline-none transition-colors duration-150 hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              <span>Dokunarak veya boşluk tuşuyla açın</span>
            </button>
          )}
        </CardContent>
      </Card>

      <div className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-3">
        {(Object.keys(RESULT_LABELS) as ReviewResult[]).map((result) => (
          <Button
            key={result}
            type="button"
            size="lg"
            variant={result === "hatirladim" ? "default" : "outline"}
            disabled={!revealed}
            onClick={() => onResult(result)}
            className="min-h-11 justify-between px-4 sm:justify-center"
          >
            <span>{RESULT_LABELS[result]}</span>
            <kbd className="rounded border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-foreground">
              {RESULT_SHORTCUTS[result]}
            </kbd>
          </Button>
        ))}
      </div>
    </div>
  );
}

export function TekrarlarClient({
  initialQueue,
  totalDue,
}: {
  initialQueue: TekrarQueueItem[];
  totalDue: number;
}) {
  const [queue, setQueue] = useState(initialQueue);
  const [mode, setMode] = useState<"list" | "review" | "summary">("list");
  const [index, setIndex] = useState(0);
  const [tally, setTally] = useState<Record<ReviewResult, number>>({
    unuttum: 0,
    kismen: 0,
    hatirladim: 0,
  });

  const mutation = useMutation({ mutationFn: submitReview });
  // Başarısız (nadir — ağ/oturum) kayıtların etiketleri: kart akışını
  // kesmeden, oturum sonunda kullanıcıyı bilgilendirmek için.
  const [failedLabels, setFailedLabels] = useState<string[]>([]);

  function startReview() {
    setIndex(0);
    setTally({ unuttum: 0, kismen: 0, hatirladim: 0 });
    setFailedLabels([]);
    setMode("review");
  }

  // Kart, sunucu yanıtı beklenmeden ANINDA ilerler (Discord/Linear tarzı
  // optimistic ilerleme — fiziksel kart destesi çevirir gibi); `submitReview`
  // arka planda gönderilir. Bir tekrar oturumu 10-40 kart olabildiğinden,
  // öncekindeki "her kartta round-trip bekle" deseni oturumu round-trip
  // sayısı kadar yavaşlatıyordu. Nadir bir yazma hatası olursa kart pozisyonu
  // geri alınmaz (kafa karıştırır) — yalnızca oturum özetinde bildirilir.
  function handleResult(result: ReviewResult) {
    const item = queue[index];
    if (!item) return;

    setTally((prev) => ({ ...prev, [result]: prev[result] + 1 }));
    mutation.mutate(
      { srItemId: item.id, result },
      {
        onSuccess: (outcome) => {
          if (!outcome.ok) setFailedLabels((prev) => [...prev, item.label]);
        },
        onError: () => setFailedLabels((prev) => [...prev, item.label]),
      },
    );

    if (index + 1 >= queue.length) {
      setQueue([]);
      setMode("summary");
    } else {
      setIndex((prev) => prev + 1);
    }
  }

  if (mode === "review" && queue[index]) {
    return (
      <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-8 border-t-2 border-t-[var(--section-accent)] bg-[var(--app-canvas)] p-4 sm:p-6">
        <div className="flex w-full max-w-lg items-center justify-between">
          <h1 className="font-heading text-sm font-semibold text-foreground">Aralıklı Tekrar Oturumu</h1>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setMode("list")}
            className="min-h-10"
          >
            Kuyruğa dön
          </Button>
        </div>
        <ReviewCard
          key={queue[index].id}
          item={queue[index]}
          index={index}
          total={queue.length}
          onResult={handleResult}
        />
      </div>
    );
  }

  if (mode === "summary") {
    return (
      <div className="fixed inset-0 z-40 flex flex-col items-center justify-center border-t-2 border-t-[var(--success)] bg-[var(--app-canvas)] p-4 sm:p-6">
        <div className="flex w-full max-w-md flex-col items-center gap-6 rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-6 text-center shadow-[var(--app-shadow)] sm:p-8">
          <div className="flex size-12 items-center justify-center rounded-xl bg-[var(--success)]/12 text-[var(--success)]">
            <CheckCircle2 className="size-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-semibold text-foreground">Oturum tamamlandı</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Bugünün tekrar değerlendirmesi kaydedildi.
            </p>
          </div>
          <div className="grid w-full grid-cols-3 gap-2.5">
            <div className="rounded-lg bg-[var(--app-surface-subtle)] p-3">
              <span className="block text-xs text-muted-foreground">Unuttum</span>
              <strong className="mt-1 block text-xl font-semibold text-[var(--danger)] tabular-nums">
                {tally.unuttum}
              </strong>
            </div>
            <div className="rounded-lg bg-[var(--app-surface-subtle)] p-3">
              <span className="block text-xs text-muted-foreground">Kısmen</span>
              <strong className="mt-1 block text-xl font-semibold text-[var(--warning)] tabular-nums">
                {tally.kismen}
              </strong>
            </div>
            <div className="rounded-lg bg-[var(--app-surface-subtle)] p-3">
              <span className="block text-xs text-muted-foreground">Hatırladım</span>
              <strong className="mt-1 block text-xl font-semibold text-[var(--success)] tabular-nums">
                {tally.hatirladim}
              </strong>
            </div>
          </div>
          {failedLabels.length > 0 && (
            <p
              role="alert"
              className="w-full rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]"
            >
              {failedLabels.length} kart kaydedilemedi: {failedLabels.join(", ")}. Lütfen tekrar deneyin.
            </p>
          )}
          <div className="flex w-full flex-col gap-2 sm:flex-row">
            <Link
              href="/gunluk"
              className={`${buttonVariants({ variant: "default", size: "lg" })} min-h-11 flex-1`}
            >
              Günlük Çalışma&apos;ya Dön
            </Link>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => setMode("list")}
              className="min-h-11 gap-1.5"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Kuyruk
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-page flex flex-col gap-7">
      <header className="grid gap-5 border-b border-[var(--app-line)] pb-7 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <p className="app-eyebrow">Hafıza döngüsü</p>
          <h1 className="app-page-heading mt-3">Unutmayı bekleme. Bilgiyi zamanında geri çağır.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            Kuyruk, bugün hatırlanması gerekenleri en öne getirir.
          </p>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4 lg:justify-end">
          <div className="lg:text-right">
            <strong className="text-4xl font-semibold text-[var(--section-accent)] tabular-nums sm:text-5xl">
              {totalDue}
            </strong>
            <div className="mt-1 text-xs font-semibold text-muted-foreground">Vadesi gelen</div>
          </div>
          {queue.length > 0 && (
            <Button
              type="button"
              size="lg"
              data-primary-action
              onClick={startReview}
              className="min-h-11 gap-2 px-5"
            >
              <Play className="size-4" aria-hidden="true" />
              Tekrarı Başlat
            </Button>
          )}
        </div>
      </header>

      {queue.length === 0 ? (
        <div className="border-l-2 border-[var(--success)] bg-[var(--app-surface)] px-5 py-6">
          <p className="font-semibold text-foreground">Tekrar borcu yok.</p>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Bugünün hafıza döngüsü tamamlandı.
          </p>
          <Link
            href="/gunluk"
            className={`${buttonVariants({ variant: "outline", size: "lg" })} mt-4 min-h-11`}
          >
            Günlük Çalışma&apos;ya Dön
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)]">
          <div className="flex items-center justify-between border-b border-[var(--app-soft-line)] bg-[var(--app-surface-strong)] px-4 py-2.5 text-xs font-semibold text-muted-foreground">
            <span>Bugünün tekrar kuyruğu</span>
            <span className="tabular-nums">{queue.length} öğe</span>
          </div>
          <div className="grid grid-cols-1 divide-y divide-[var(--app-soft-line)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
            {queue.map((item) => (
              <Card
                key={item.id}
                size="sm"
                className="rounded-none border-b border-[var(--app-soft-line)] bg-transparent ring-0 sm:border-r"
              >
                <CardContent className="flex items-center justify-between gap-3 py-1">
                  <span className="min-w-0 break-words text-sm font-medium text-foreground">
                    {item.label}
                  </span>
                  <Badge variant="outline" className="shrink-0 tabular-nums">
                    Adım {item.currentStep}
                  </Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
