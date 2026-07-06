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
  isPending,
}: {
  item: TekrarQueueItem;
  index: number;
  total: number;
  onResult: (result: ReviewResult) => void;
  isPending: boolean;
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
      if (revealed && !isPending) {
        const result = RESULT_KEYS[e.key];
        if (result) onResult(result);
      }
    }
    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [revealed, isPending, onResult]);

  return (
    <div key={item.id} className="flex w-full max-w-md animate-in flex-col items-center gap-6 fade-in slide-in-from-right-8 duration-150">
      <span className="text-sm tabular-nums text-muted-foreground">
        {index + 1} / {total}
      </span>

      <Card
        className="flex min-h-56 w-full cursor-pointer items-center justify-center p-8 text-center"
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
            disabled={!revealed || isPending}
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

  function startReview() {
    setIndex(0);
    setTally({ unuttum: 0, kismen: 0, hatirladim: 0 });
    setMode("review");
  }

  async function handleResult(result: ReviewResult) {
    const item = queue[index];
    if (!item) return;

    const outcome = await mutation.mutateAsync({ srItemId: item.id, result });
    if (!outcome.ok) return;

    setTally((prev) => ({ ...prev, [result]: prev[result] + 1 }));

    if (index + 1 >= queue.length) {
      setQueue([]);
      setMode("summary");
    } else {
      setIndex((prev) => prev + 1);
    }
  }

  if (mode === "review" && queue[index]) {
    return (
      <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-8 bg-background p-6">
        <ReviewCard
          key={queue[index].id}
          item={queue[index]}
          index={index}
          total={queue.length}
          onResult={handleResult}
          isPending={mutation.isPending}
        />
      </div>
    );
  }

  if (mode === "summary") {
    return (
      <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 bg-background p-6 text-center">
        <h1 className="text-xl font-medium">Oturum tamamlandı</h1>
        <div className="flex gap-4 text-sm text-muted-foreground">
          <span>Unuttum: {tally.unuttum}</span>
          <span>Kısmen: {tally.kismen}</span>
          <span>Hatırladım: {tally.hatirladim}</span>
        </div>
        <Link href="/gunluk">
          <Button type="button">Günlük Çalışma&apos;ya Dön</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <h1 className="text-lg font-medium">Bugünün Tekrarları</h1>
      <p className="text-sm text-muted-foreground">
        {totalDue} madde bekliyor{totalDue > queue.length ? ` (kuyrukta ilk ${queue.length} tanesi)` : ""}.
      </p>

      {queue.length === 0 ? (
        <p className="text-sm text-muted-foreground">Bugün için vadesi gelen tekrar yok.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {queue.map((item) => (
              <Card key={item.id} size="sm">
                <CardContent className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm">{item.label}</span>
                  <Badge variant="outline">Adım {item.currentStep}</Badge>
                </CardContent>
              </Card>
            ))}
          </div>
          <Button type="button" onClick={startReview} className="w-fit">
            Tekrarı Başlat
          </Button>
        </>
      )}
    </div>
  );
}
