"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Coffee } from "lucide-react";
import { Button } from "@/components/ui/button";
import { declareRestDay } from "@/actions/program";

export function RestDayButton({ programDayId }: { programDayId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="secondary"
        size="lg"
        className="h-11 w-full sm:w-fit"
        disabled={isPending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await declareRestDay({ programDayId });
            if (!result.ok) {
              setError(result.error);
              return;
            }
            router.refresh();
          });
        }}
      >
        <Coffee className="size-4" aria-hidden="true" />
        {isPending ? "İlan ediliyor…" : "Dinlenme İlan Et"}
      </Button>
      {error ? (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
