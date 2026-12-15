"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { setTopicCompleted } from "@/actions/topics";

/** Bölüm 6.5, RT2-09 — konu tamamlama aksiyonu: trg_topic_create_sr'yi tetikler. */
export function CompleteTopicButton({ topicId, isCompleted }: { topicId: string; isCompleted: boolean }) {
  const [completed, setCompleted] = useState(isCompleted);
  const mutation = useMutation({ mutationFn: setTopicCompleted });

  async function handleClick() {
    const result = await mutation.mutateAsync({ topicId });
    if (result.ok) setCompleted(true);
  }

  if (completed) {
    return (
      <Button type="button" disabled variant="outline" size="lg" className="min-h-11">
        Konu Tamamlandı
      </Button>
    );
  }

  return (
    <Button
      type="button"
      size="lg"
      data-primary-action
      disabled={mutation.isPending}
      onClick={handleClick}
      className="min-h-11"
    >
      {mutation.isPending ? "İşleniyor…" : "Konuyu Tamamla"}
    </Button>
  );
}
