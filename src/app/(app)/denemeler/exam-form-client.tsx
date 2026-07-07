"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { calculateNet } from "@/domain/net";
import { createExam, updateExam } from "@/actions/exams";
import { EXAM_TYPE_LABELS } from "./labels";
import type { SubjectOption, TopicOption } from "./data";

type ExamType = keyof typeof EXAM_TYPE_LABELS;

type SubjectRow = { correct: number; wrong: number; blank: number };
type TopicRow = { correct: number; wrong: number };

export type ExistingExam = {
  id: string;
  date: string;
  name: string;
  publisher: string | null;
  type: ExamType;
  durationMin: number | null;
  note: string | null;
  subjectResults: { subjectId: string; correct: number; wrong: number; blank: number }[];
  topicResults: { topicId: string; correctCount: number; wrongCount: number }[];
};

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
          className="flex size-9 items-center justify-center rounded-md border border-border hover:bg-accent"
        >
          −
        </button>
        <span className="w-8 text-center text-base font-semibold tabular-nums">{value}</span>
        <button
          type="button"
          aria-label={`${label} artır`}
          onClick={() => onChange(value + 1)}
          className="flex size-9 items-center justify-center rounded-md border border-border hover:bg-accent"
        >
          +
        </button>
      </div>
    </div>
  );
}

function buildInitialSubjectRows(
  subjects: SubjectOption[],
  existing?: ExistingExam,
): Record<string, SubjectRow> {
  const rows: Record<string, SubjectRow> = {};
  for (const s of subjects) {
    const found = existing?.subjectResults.find((r) => r.subjectId === s.id);
    rows[s.id] = found
      ? { correct: found.correct, wrong: found.wrong, blank: found.blank }
      : { correct: 0, wrong: 0, blank: 0 };
  }
  return rows;
}

function buildInitialTopicRows(existing?: ExistingExam): Record<string, TopicRow> {
  const rows: Record<string, TopicRow> = {};
  if (existing) {
    for (const r of existing.topicResults) {
      rows[r.topicId] = { correct: r.correctCount, wrong: r.wrongCount };
    }
  }
  return rows;
}

/**
 * Bölüm 6.9/15.5 — Deneme Merkezi tek sayfa formu: meta → altı ders D/Y/B
 * stepper'ı (canlı net, `net.ts`) → opsiyonel konu kırılımı (yalnızca
 * sonucu olan derslerin konuları, doğru+yanlış — RT2-11). `totalQuestions`
 * ayrı bir alan olarak istenmez; ders satırlarının toplamından türetilir.
 */
export function ExamFormClient({
  subjects,
  topics,
  defaultDate,
  existingExam,
}: {
  subjects: SubjectOption[];
  topics: TopicOption[];
  defaultDate: string;
  existingExam?: ExistingExam;
}) {
  const router = useRouter();
  const [date, setDate] = useState(existingExam?.date ?? defaultDate);
  const [name, setName] = useState(existingExam?.name ?? "");
  const [publisher, setPublisher] = useState(existingExam?.publisher ?? "");
  const [type, setType] = useState<ExamType>(existingExam?.type ?? "genel_deneme");
  const [durationMin, setDurationMin] = useState(existingExam?.durationMin?.toString() ?? "");
  const [note, setNote] = useState(existingExam?.note ?? "");
  const [subjectRows, setSubjectRows] = useState<Record<string, SubjectRow>>(() =>
    buildInitialSubjectRows(subjects, existingExam),
  );
  const [topicRows, setTopicRows] = useState<Record<string, TopicRow>>(() =>
    buildInitialTopicRows(existingExam),
  );
  const [error, setError] = useState<string | null>(null);

  const createMutation = useMutation({ mutationFn: createExam });
  const updateMutation = useMutation({ mutationFn: updateExam });
  const isPending = createMutation.isPending || updateMutation.isPending;

  const totalNet = useMemo(
    () =>
      subjects.reduce((sum, s) => {
        const row = subjectRows[s.id];
        return sum + calculateNet(row.correct, row.wrong);
      }, 0),
    [subjects, subjectRows],
  );

  const subjectsWithResults = subjects.filter((s) => {
    const row = subjectRows[s.id];
    return row.correct + row.wrong + row.blank > 0;
  });

  function updateSubjectRow(subjectId: string, field: keyof SubjectRow, value: number) {
    setSubjectRows((prev) => ({ ...prev, [subjectId]: { ...prev[subjectId], [field]: value } }));
  }

  function updateTopicRow(topicId: string, field: keyof TopicRow, value: number) {
    setTopicRows((prev) => {
      const current = prev[topicId] ?? { correct: 0, wrong: 0 };
      return { ...prev, [topicId]: { ...current, [field]: value } };
    });
  }

  async function handleSubmit() {
    setError(null);
    if (!name.trim()) {
      setError("Deneme adı zorunlu.");
      return;
    }

    const subjectResults = subjects.map((s) => ({ subjectId: s.id, ...subjectRows[s.id] }));
    const totalQuestions = subjectResults.reduce((sum, r) => sum + r.correct + r.wrong + r.blank, 0);
    if (totalQuestions === 0) {
      setError("En az bir ders için sonuç girilmeli.");
      return;
    }

    const topicResults = Object.entries(topicRows)
      .filter(([, row]) => row.correct + row.wrong > 0)
      .map(([topicId, row]) => ({
        topicId,
        correctCount: row.correct,
        wrongCount: row.wrong,
        blankCount: 0,
      }));

    const payload = {
      date,
      name: name.trim(),
      publisher: publisher.trim() || null,
      type,
      durationMin: durationMin ? Number(durationMin) : null,
      totalQuestions,
      note: note.trim() || null,
      subjectResults,
      topicResults,
    };

    const result = existingExam
      ? await updateMutation.mutateAsync({ id: existingExam.id, ...payload })
      : await createMutation.mutateAsync(payload);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    const examId = existingExam?.id ?? (result.data as { id: string }).id;
    router.push(`/denemeler/${examId}/analiz`);
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <h1 className="text-lg font-medium">{existingExam ? "Denemeyi Düzenle" : "Deneme Ekle"}</h1>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="exam-name">Ad</Label>
          <Input id="exam-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="exam-publisher">Yayınevi (opsiyonel)</Label>
          <Input id="exam-publisher" value={publisher} onChange={(e) => setPublisher(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="exam-date">Tarih</Label>
          <Input id="exam-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="exam-type">Tip</Label>
          <select
            id="exam-type"
            value={type}
            onChange={(e) => setType(e.target.value as ExamType)}
            className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
          >
            {(Object.keys(EXAM_TYPE_LABELS) as ExamType[]).map((t) => (
              <option key={t} value={t}>
                {EXAM_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="exam-duration">Süre (dk, opsiyonel)</Label>
          <Input
            id="exam-duration"
            type="number"
            min={1}
            value={durationMin}
            onChange={(e) => setDurationMin(e.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-muted-foreground">Ders Sonuçları</h2>
          <span className="text-lg font-semibold tabular-nums">Toplam Net: {totalNet.toFixed(2)}</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((s) => {
            const row = subjectRows[s.id];
            return (
              <div key={s.id} className="flex flex-col gap-2 rounded-md border border-border p-3">
                <span className="text-sm font-medium">{s.name}</span>
                <div className="flex justify-between gap-1">
                  <Stepper label="D" value={row.correct} onChange={(v) => updateSubjectRow(s.id, "correct", v)} />
                  <Stepper label="Y" value={row.wrong} onChange={(v) => updateSubjectRow(s.id, "wrong", v)} />
                  <Stepper label="B" value={row.blank} onChange={(v) => updateSubjectRow(s.id, "blank", v)} />
                </div>
                <span className="text-xs text-muted-foreground">
                  Net: {calculateNet(row.correct, row.wrong).toFixed(2)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {subjectsWithResults.length > 0 && (
        <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
          <h2 className="text-sm font-medium text-muted-foreground">
            Konu Kırılımı (opsiyonel — doğru + yanlış)
          </h2>
          {subjectsWithResults.map((s) => {
            const subjectTopics = topics.filter((t) => t.subjectId === s.id);
            if (subjectTopics.length === 0) return null;
            return (
              <div key={s.id} className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">{s.name}</span>
                {subjectTopics.map((t) => {
                  const row = topicRows[t.id] ?? { correct: 0, wrong: 0 };
                  return (
                    <div key={t.id} className="flex items-center gap-2 text-sm">
                      <span className="flex-1 truncate">{t.name}</span>
                      <Input
                        type="number"
                        min={0}
                        aria-label={`${t.name} doğru`}
                        value={row.correct}
                        onChange={(e) => updateTopicRow(t.id, "correct", Math.max(0, Number(e.target.value)))}
                        className="h-8 w-16"
                      />
                      <Input
                        type="number"
                        min={0}
                        aria-label={`${t.name} yanlış`}
                        value={row.wrong}
                        onChange={(e) => updateTopicRow(t.id, "wrong", Math.max(0, Number(e.target.value)))}
                        className="h-8 w-16"
                      />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="exam-note">Not (opsiyonel)</Label>
        <Textarea id="exam-note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      <Button type="button" disabled={isPending} onClick={handleSubmit} className="w-fit">
        {isPending ? "Kaydediliyor…" : "Kaydet"}
      </Button>
    </div>
  );
}
