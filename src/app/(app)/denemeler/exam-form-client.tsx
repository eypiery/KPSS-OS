"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Stepper } from "@/components/ui/stepper";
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
    <div className="app-page flex flex-col gap-7">
      <header className="flex flex-col gap-4 border-b border-[var(--app-line)] pb-7">
        <Link
          href="/denemeler"
          className={`${buttonVariants({ variant: "ghost", size: "sm" })} -ml-2 w-fit min-h-10 gap-1.5 text-muted-foreground`}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Denemelere dön
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="app-eyebrow">Deneme girişi</p>
            <h1 className="app-page-heading mt-2">
              {existingExam ? "Denemeyi Düzenle" : "Deneme Ekle"}
            </h1>
          </div>
          <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] px-4 py-2.5 sm:text-right">
            <span className="block text-xs text-muted-foreground">Canlı Toplam Net</span>
            <strong className="text-2xl font-semibold text-[var(--section-accent)] tabular-nums">
              {totalNet.toFixed(2)}
            </strong>
          </div>
        </div>
      </header>

      <section
        aria-labelledby="exam-meta-heading"
        className="flex flex-col gap-4 rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-5"
      >
        <h2 id="exam-meta-heading" className="font-heading text-base font-semibold text-foreground">
          Deneme Bilgileri
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
              className="select-native min-h-10"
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
      </section>

      <section
        aria-labelledby="exam-subjects-heading"
        className="flex flex-col gap-4 rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-soft-line)] pb-3">
          <h2 id="exam-subjects-heading" className="font-heading text-base font-semibold text-foreground">
            Ders Sonuçları
          </h2>
          <span className="text-base font-semibold text-foreground tabular-nums">
            Toplam Net: {totalNet.toFixed(2)}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((s) => {
            const row = subjectRows[s.id];
            return (
              <div
                key={s.id}
                className="flex flex-col gap-3 rounded-lg border border-[var(--app-soft-line)] bg-[var(--app-surface-strong)] p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{s.name}</span>
                  <span className="text-xs font-semibold text-[var(--section-accent)] tabular-nums">
                    {calculateNet(row.correct, row.wrong).toFixed(2)} net
                  </span>
                </div>
                <div className="flex justify-between gap-1">
                  <Stepper size="sm" label="D" value={row.correct} onChange={(v) => updateSubjectRow(s.id, "correct", v)} />
                  <Stepper size="sm" label="Y" value={row.wrong} onChange={(v) => updateSubjectRow(s.id, "wrong", v)} />
                  <Stepper size="sm" label="B" value={row.blank} onChange={(v) => updateSubjectRow(s.id, "blank", v)} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {subjectsWithResults.length > 0 && (
        <section
          aria-labelledby="exam-topics-heading"
          className="flex flex-col gap-4 rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-5"
        >
          <h2 id="exam-topics-heading" className="font-heading text-base font-semibold text-foreground">
            Konu Kırılımı (opsiyonel — doğru + yanlış)
          </h2>
          <div className="flex flex-col gap-4">
            {subjectsWithResults.map((s) => {
              const subjectTopics = topics.filter((t) => t.subjectId === s.id);
              if (subjectTopics.length === 0) return null;
              return (
                <div key={s.id} className="flex flex-col gap-2">
                  <h3 className="border-b border-[var(--app-soft-line)] pb-1 text-xs font-semibold text-muted-foreground">
                    {s.name}
                  </h3>
                  <div className="flex flex-col gap-2">
                    {subjectTopics.map((t) => {
                      const row = topicRows[t.id] ?? { correct: 0, wrong: 0 };
                      return (
                        <div key={t.id} className="flex items-center gap-2 text-sm">
                          <span className="min-w-0 flex-1 break-words text-foreground">{t.name}</span>
                          <Input
                            type="number"
                            min={0}
                            aria-label={`${t.name} doğru`}
                            value={row.correct}
                            onChange={(e) => updateTopicRow(t.id, "correct", Math.max(0, Number(e.target.value)))}
                            className="h-10 w-18 text-base tabular-nums sm:h-9 sm:w-16 sm:text-sm"
                          />
                          <Input
                            type="number"
                            min={0}
                            aria-label={`${t.name} yanlış`}
                            value={row.wrong}
                            onChange={(e) => updateTopicRow(t.id, "wrong", Math.max(0, Number(e.target.value)))}
                            className="h-10 w-18 text-base tabular-nums sm:h-9 sm:w-16 sm:text-sm"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section
        aria-labelledby="exam-note-heading"
        className="flex flex-col gap-3 rounded-xl border border-[var(--app-line)] bg-[var(--app-surface)] p-5"
      >
        <h2 id="exam-note-heading" className="font-heading text-base font-semibold text-foreground">
          Deneme Notu
        </h2>
        <div className="flex flex-col gap-2">
          <Label htmlFor="exam-note">Not (opsiyonel)</Label>
          <Textarea id="exam-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </section>

      {error ? (
        <p role="alert" className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-4 py-3 text-sm font-medium text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <Button
          type="button"
          size="lg"
          data-primary-action
          disabled={isPending}
          onClick={handleSubmit}
          className="min-h-11 px-6"
        >
          {isPending ? "Kaydediliyor…" : "Kaydet"}
        </Button>
        <Link
          href="/denemeler"
          className={`${buttonVariants({ variant: "outline", size: "lg" })} min-h-11`}
        >
          Vazgeç
        </Link>
      </div>
    </div>
  );
}
