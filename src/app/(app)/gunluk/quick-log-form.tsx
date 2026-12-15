"use client";

import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChipToggle } from "@/components/ui/chip-toggle";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Stepper } from "@/components/ui/stepper";
import {
  createStudySession,
  deleteStudySession,
  updateStudySession,
  type StudySessionSummary,
} from "@/actions/study-sessions";
import type { SubjectOption, TopicOption } from "./data";

function TopicAutocomplete({
  topics,
  value,
  onChange,
}: {
  topics: TopicOption[];
  value: string | null;
  onChange: (topicId: string) => void;
}) {
  const selected = topics.find((t) => t.id === value) ?? null;

  return (
    <Combobox
      items={topics}
      value={selected}
      onValueChange={(next: TopicOption | null) => {
        if (next) onChange(next.id);
      }}
      itemToStringLabel={(t: TopicOption) => t.name}
      isItemEqualToValue={(a: TopicOption, b: TopicOption) => a.id === b.id}
    >
      <ComboboxInput
        id="quick-log-topic"
        aria-label="Konu ara"
        placeholder="Konu ara…"
        showTrigger={false}
      />
      <ComboboxContent>
        <ComboboxEmpty>Konu bulunamadı.</ComboboxEmpty>
        <ComboboxList>
          {(item: TopicOption) => (
            <ComboboxItem key={item.id} value={item}>
              {item.name}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

export function QuickLogForm({
  subjects,
  topics,
  defaultSubjectId,
  defaultTaskId,
  onLogged,
}: {
  subjects: SubjectOption[];
  topics: TopicOption[];
  defaultSubjectId: string | null;
  defaultTaskId: string | null;
  onLogged: (summary: StudySessionSummary) => void;
}) {
  const [subjectId, setSubjectId] = useState<string | null>(defaultSubjectId);
  const [topicId, setTopicId] = useState<string | null>(null);
  const [correct, setCorrect] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [blank, setBlank] = useState(0);
  const [source, setSource] = useState("");
  const [lastEntry, setLastEntry] = useState<StudySessionSummary | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  const topicsForSubject = topics.filter((t) => t.subjectId === subjectId);
  const questionCount = correct + wrong + blank;

  const createMutation = useMutation({
    mutationFn: createStudySession,
  });
  const updateMutation = useMutation({ mutationFn: updateStudySession });
  const deleteMutation = useMutation({ mutationFn: deleteStudySession });

  const [error, setError] = useState<string | null>(null);
  // QA Medium #7: `mutation.isPending` React state'i senkron click event'lerine
  // göre bir render gecikmeyle güncellenir — art arda hızlı çift tıklamada her
  // iki click de `disabled` güncellenmeden ÖNCE ateşlenip iki kayıt açabiliyordu
  // (DB'de doğrulandı). Ref senkron olduğu için bu yarış koşulunu kapatır.
  const isSubmittingRef = useRef(false);

  function resetSteppers() {
    setCorrect(0);
    setWrong(0);
    setBlank(0);
    // Bölüm 15.2: "Form sıfırlanır ama ders/kaynak kalır (seri giriş < 40 sn)."
  }

  async function handleSubmit() {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    try {
      setError(null);
      if (!subjectId || !topicId) {
        setError("Ders ve konu seçimi zorunlu.");
        return;
      }

      if (isEditing && lastEntry) {
        const result = await updateMutation.mutateAsync({
          id: lastEntry.id,
          subjectId,
          topicId,
          taskId: defaultTaskId,
          questionCount,
          correct,
          wrong,
          blank,
          source: source || null,
        });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        const summary: StudySessionSummary = {
          id: lastEntry.id,
          subjectId,
          subjectName: subjects.find((s) => s.id === subjectId)?.name ?? "",
          topicId,
          topicName: topicsForSubject.find((t) => t.id === topicId)?.name ?? "",
          taskId: defaultTaskId,
          questionCount,
          correct,
          wrong,
          blank,
        };
        setLastEntry(summary);
        setIsEditing(false);
        onLogged(summary);
        resetSteppers();
        return;
      }

      const result = await createMutation.mutateAsync({
        subjectId,
        topicId,
        taskId: defaultTaskId,
        questionCount,
        correct,
        wrong,
        blank,
        source: source || null,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setLastEntry(result.data);
      onLogged(result.data);
      resetSteppers();
    } finally {
      isSubmittingRef.current = false;
    }
  }

  async function handleUndo() {
    if (!lastEntry) return;
    const result = await deleteMutation.mutateAsync(lastEntry.id);
    if (result.ok) {
      setLastEntry(null);
    }
  }

  function handleEdit() {
    if (!lastEntry) return;
    setSubjectId(lastEntry.subjectId);
    setTopicId(lastEntry.topicId);
    setCorrect(lastEntry.correct);
    setWrong(lastEntry.wrong);
    setBlank(lastEntry.blank);
    setIsEditing(true);
  }

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="flex flex-col gap-5 p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-heading text-base font-semibold text-foreground">Hızlı Soru Girişi</h2>
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          Toplam {questionCount} soru
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <Label>Ders</Label>
        <div className="flex flex-wrap gap-1.5">
          {subjects.map((s) => (
            <ChipToggle
              key={s.id}
              selected={subjectId === s.id}
              onClick={() => {
                setSubjectId(s.id);
                setTopicId(null);
              }}
            >
              {s.name}
            </ChipToggle>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="quick-log-topic">Konu</Label>
        <TopicAutocomplete topics={topicsForSubject} value={topicId} onChange={setTopicId} />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-4 rounded-xl bg-[var(--app-surface-subtle)] px-3 py-4 sm:gap-6">
        <Stepper label="Doğru" value={correct} onChange={setCorrect} />
        <Stepper label="Yanlış" value={wrong} onChange={setWrong} />
        <Stepper label="Boş" value={blank} onChange={setBlank} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="source">Kaynak (opsiyonel)</Label>
        <Input
          id="source"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          placeholder="Örn. Pegem Deneme / Soru Bankası"
        />
      </div>

      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-[color-mix(in_srgb,var(--danger)_10%,var(--app-surface))] px-3 py-2 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}

      <Button
        type="button"
        size="lg"
        data-primary-action="true"
        className="h-11 w-full"
        disabled={isPending || questionCount === 0}
        onClick={handleSubmit}
      >
        {isPending ? "Kaydediliyor…" : isEditing ? "Güncelle" : "Kaydet"}
      </Button>

      {lastEntry ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface-strong)] px-3.5 py-2.5 text-sm">
          <span className="inline-flex min-w-0 items-center gap-2 text-foreground tabular-nums">
            <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
            <span className="truncate">
              Son giriş: {lastEntry.subjectName}/{lastEntry.topicName} · {lastEntry.questionCount} soru
            </span>
          </span>
          <span className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex min-h-10 cursor-pointer items-center rounded-lg px-2.5 text-xs font-semibold text-foreground underline underline-offset-4 transition-colors hover:bg-[var(--app-hover)]"
            >
              Geri Al
            </button>
            <button
              type="button"
              onClick={handleEdit}
              className="inline-flex min-h-10 cursor-pointer items-center rounded-lg px-2.5 text-xs font-semibold text-foreground underline underline-offset-4 transition-colors hover:bg-[var(--app-hover)]"
            >
              Düzenle
            </button>
          </span>
        </div>
      ) : null}
    </div>
  );
}
