"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { submitReview } from "@/actions/sr";
import type { ReviewResult } from "@/domain/sr";
import type { TekrarQueueItem } from "./data";

const RESULT_LABELS: Record<ReviewResult, string> = {
  unuttum: "Unuttum",
  kismen: "Kısmen",
  hatirladim: "Hatırladım",
};

const RESULT_KEYS: Record<string, ReviewResult> = { "1": "unuttum", "2": "kismen", "3": "hatirladim" };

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

  return (
    <div key={item.id} className="flex w-full max-w-md animate-in flex-col items-center gap-6 fade-in slide-in-from-right-8 duration-150">
      <span className="text-sm tabular-nums text-muted-foreground">
        {index + 1} / {total}
      </span>

      <Card
        className="flex min-h-72 w-full cursor-pointer items-center justify-center border-t-2 border-[var(--spectrum-cyan)] bg-[var(--app-surface)] p-8 text-center shadow-[var(--app-shadow-deep)] ring-1 ring-[color-mix(in_srgb,var(--spectrum-cyan)_24%,var(--app-line))]"
        onClick={() => setRevealed(true)}
      >
        <CardContent className="flex flex-col items-center gap-3">
          {revealed ? (
            <>
              <Badge variant="outline">Adım {item.currentStep}</Badge>
              <p className="text-lg font-medium">{item.label}</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Dokunarak veya boşluk tuşuyla açın</p>
          )}
        </CardContent>
      </Card>

      <div className="grid w-full grid-cols-3 gap-2">
        {(Object.keys(RESULT_LABELS) as ReviewResult[]).map((result) => (
          <Button
            key={result}
            type="button"
            variant={result === "hatirladim" ? "default" : "outline"}
            disabled={!revealed}
            onClick={() => onResult(result)}
            className="h-11"
          >
            {RESULT_LABELS[result]}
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
      <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-8 bg-[linear-gradient(145deg,color-mix(in_srgb,var(--spectrum-cyan)_12%,transparent),transparent_38%),var(--background)] p-6">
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
      <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 bg-[linear-gradient(145deg,color-mix(in_srgb,var(--spectrum-emerald)_12%,transparent),transparent_38%),var(--background)] p-6 text-center">
        <h1 className="text-xl font-medium">Oturum tamamlandı</h1>
        <div className="flex gap-4 text-sm text-muted-foreground">
          <span>Unuttum: {tally.unuttum}</span>
          <span>Kısmen: {tally.kismen}</span>
          <span>Hatırladım: {tally.hatirladim}</span>
        </div>
        {failedLabels.length > 0 && (
          <p role="alert" className="max-w-sm text-sm text-danger">
            {failedLabels.length} kart kaydedilemedi: {failedLabels.join(", ")}. Lütfen tekrar deneyin.
          </p>
        )}
        <Link href="/gunluk">
          <Button type="button">Günlük Çalışma&apos;ya Dön</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="app-page">
      <header className="mb-9 grid gap-6 border-b border-[var(--app-line)] pb-8 lg:grid-cols-[1fr_auto] lg:items-end">
        <div><p className="app-eyebrow">Hafıza döngüsü</p><h1 className="app-page-heading mt-3">Unutmayı bekleme. Bilgiyi zamanında geri çağır.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Kuyruk, bugün hatırlanması gerekenleri en öne getirir.</p></div>
        <div className="lg:text-right"><strong className="text-5xl font-semibold text-[var(--spectrum-cyan)] tabular-nums">{totalDue}</strong><div className="mt-1 text-[10px] font-semibold text-muted-foreground uppercase">Vadesi gelen</div></div>
      </header>

      {queue.length === 0 ? (
        <div className="border-l-2 border-[var(--spectrum-emerald)] bg-[var(--app-surface)] px-5 py-6"><p className="font-semibold">Tekrar borcu yok.</p><p className="mt-2 text-sm text-muted-foreground">Bugünün hafıza döngüsü tamamlandı.</p></div>
      ) : (
        <>
          <div className="grid grid-cols-1 overflow-hidden border-y border-[var(--app-line)] sm:grid-cols-2 lg:grid-cols-3">
            {queue.map((item) => (
              <Card key={item.id} size="sm" className="rounded-none bg-transparent ring-0 sm:border-r sm:border-[var(--app-soft-line)]">
                <CardContent className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm">{item.label}</span>
                  <Badge variant="outline">Adım {item.currentStep}</Badge>
                </CardContent>
              </Card>
            ))}
          </div>
          <Button type="button" onClick={startReview} className="mt-6 h-11 w-fit bg-[var(--spectrum-cyan)] px-5 text-[#071014] hover:bg-[color-mix(in_srgb,var(--spectrum-cyan)_88%,white)]">
            Tekrarı Başlat
          </Button>
        </>
      )}
    </div>
  );
}
