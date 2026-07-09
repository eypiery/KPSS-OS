"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { deleteExam } from "@/actions/exams";
import { EXAM_TYPE_LABELS } from "./labels";
import type { ExamListItem } from "./data";

export function ExamListClient({ initialExams }: { initialExams: ExamListItem[] }) {
  const [items, setItems] = useState(initialExams);
  const deleteMutation = useMutation({ mutationFn: deleteExam });

  async function handleDelete(id: string) {
    const result = await deleteMutation.mutateAsync(id);
    if (result.ok) {
      setItems((prev) => prev.filter((e) => e.id !== id));
    }
  }

  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">Henüz kayıtlı deneme yok.</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((exam) => (
        <Card key={exam.id}>
          <CardContent className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium">{exam.name}</span>
              <Badge variant="outline">{EXAM_TYPE_LABELS[exam.type as keyof typeof EXAM_TYPE_LABELS] ?? exam.type}</Badge>
            </div>
            <span className="text-xs text-muted-foreground">{exam.date}</span>
            <span className="text-2xl font-semibold tabular-nums">{exam.totalNet.toFixed(2)} net</span>
            <div className="flex flex-wrap gap-1">
              {exam.subjectNets.map((s, i) => (
                <Badge key={i} variant="outline" className="text-xs">
                  {s.subjectName}: {s.net.toFixed(1)}
                </Badge>
              ))}
            </div>
            <div className="flex justify-end gap-2 text-xs">
              <Link
                href={`/denemeler/${exam.id}/analiz`}
                className="link-action"
              >
                Analiz
              </Link>
              <Link
                href={`/denemeler/${exam.id}/duzenle`}
                className="link-action"
              >
                Düzenle
              </Link>
              <button
                type="button"
                onClick={() => handleDelete(exam.id)}
                className="link-action"
              >
                Sil
              </button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
