"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";
import {
  createStudySession,
  deleteStudySession,
  updateStudySession,
  type StudySessionSummary,
} from "@/actions/study-sessions";
import type { SubjectOption, TopicOption } from "./data";

function Stepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`${label} azalt`}
          onClick={() => onChange(Math.max(0, value - 1))}
          className="flex size-11 items-center justify-center rounded-md border border-border hover:bg-accent"
        >
          <Minus className="size-4" />
        </button>
        <span className="w-10 text-center text-lg font-semibold tabular-nums">{value}</span>
        <button
          type="button"
          aria-label={`${label} artır`}
          onClick={() => onChange(value + 1)}
          className="flex size-11 items-center justify-center rounded-md border border-border hover:bg-accent"
        >
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  );
}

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
      <ComboboxInput placeholder="Konu ara…" showTrigger={false} />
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

  function resetSteppers() {
    setCorrect(0);
    setWrong(0);
    setBlank(0);
    // Bölüm 15.2: "Form sıfırlanır ama ders/kaynak kalır (seri giriş < 40 sn)."
  }

  async function handleSubmit() {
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
    <div className="flex flex-col gap-4 rounded-lg border border-border p-4">
      <h2 className="text-sm font-medium text-muted-foreground">Hızlı Soru Girişi</h2>

      <div className="flex flex-col gap-2">
        <Label>Ders</Label>
        <div className="flex flex-wrap gap-1.5">
          {subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSubjectId(s.id);
                setTopicId(null);
              }}
              className={cn(
                "rounded-full border border-border px-3 py-1 text-sm",
                subjectId === s.id ? "bg-accent text-accent-foreground" : "text-muted-foreground",
              )}
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label>Konu</Label>
        <TopicAutocomplete topics={topicsForSubject} value={topicId} onChange={setTopicId} />
      </div>

      <div className="flex justify-center gap-4">
        <Stepper label="Doğru" value={correct} onChange={setCorrect} />
        <Stepper label="Yanlış" value={wrong} onChange={setWrong} />
        <Stepper label="Boş" value={blank} onChange={setBlank} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="source">Kaynak (opsiyonel)</Label>
        <Input id="source" value={source} onChange={(e) => setSource(e.target.value)} />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      <Button type="button" disabled={isPending || questionCount === 0} onClick={handleSubmit}>
        {isPending ? "Kaydediliyor…" : isEditing ? "Güncelle" : "Kaydet"}
      </Button>

      {lastEntry ? (
        <div className="flex items-center justify-between rounded-md bg-muted px-3 py-2 text-sm">
          <span>
            Son giriş: {lastEntry.subjectName}/{lastEntry.topicName} · {lastEntry.questionCount} soru
          </span>
          <span className="flex gap-2">
            <button type="button" onClick={handleUndo} className="underline">
              Geri Al
            </button>
            <button type="button" onClick={handleEdit} className="underline">
              Düzenle
            </button>
          </span>
        </div>
      ) : null}
    </div>
  );
}
