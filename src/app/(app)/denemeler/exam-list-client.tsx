"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { BarChart3, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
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
    return (
      <div className="border-l-2 border-[var(--section-accent)] bg-[var(--app-surface)] px-5 py-6">
        <p className="font-medium text-foreground">Henüz kayıtlı deneme yok.</p>
        <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">
          İlk deneme sonucunu girerek toplam net trendini ve ders bazlı boş/yanlış dengesini oluşturabilirsin.
        </p>
        <Link
          href="/denemeler/yeni"
          className={`${buttonVariants({ variant: "default", size: "lg" })} mt-4 min-h-11`}
        >
          İlk denemeni ekle
        </Link>
      </div>
    );
  }

  const latestNet = items[0]?.totalNet ?? 0;
  const bestNet = items.reduce((max, item) => (item.totalNet > max ? item.totalNet : max), items[0]!.totalNet);

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Deneme özeti" className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] px-4 py-3">
          <span className="block text-xs text-muted-foreground">Kayıtlı deneme</span>
          <strong className="mt-1 block text-xl font-semibold text-foreground tabular-nums sm:text-2xl">
            {items.length}
          </strong>
        </div>
        <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] px-4 py-3">
          <span className="block text-xs text-muted-foreground">Son deneme</span>
          <strong className="mt-1 block text-xl font-semibold text-[var(--section-accent)] tabular-nums sm:text-2xl">
            {latestNet.toFixed(2)}
          </strong>
        </div>
        <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] px-4 py-3">
          <span className="block text-xs text-muted-foreground">En yüksek net</span>
          <strong className="mt-1 block text-xl font-semibold text-[var(--success)] tabular-nums sm:text-2xl">
            {bestNet.toFixed(2)}
          </strong>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((exam) => (
          <Card
            key={exam.id}
            className="justify-between border-t-2 border-t-[var(--section-accent)] bg-[var(--app-surface)]"
          >
            <CardHeader className="gap-2 border-b border-[var(--app-soft-line)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="break-words font-heading text-base font-semibold text-foreground">
                    {exam.name}
                  </h2>
                  <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
                    {exam.date}
                  </span>
                </div>
                <Badge variant="outline" className="shrink-0">
                  {EXAM_TYPE_LABELS[exam.type as keyof typeof EXAM_TYPE_LABELS] ?? exam.type}
                </Badge>
              </div>
              <div className="pt-1">
                <strong className="text-3xl font-semibold text-foreground tabular-nums">
                  {exam.totalNet.toFixed(2)}
                </strong>
                <span className="ml-1.5 text-xs font-medium text-muted-foreground">net</span>
              </div>
            </CardHeader>

            <CardContent className="flex flex-wrap gap-1.5">
              {exam.subjectNets.map((s, i) => (
                <span
                  key={i}
                  className="inline-flex items-center rounded-md border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] px-2 py-1 text-xs text-foreground tabular-nums"
                >
                  {s.subjectName}: {s.net.toFixed(1)}
                </span>
              ))}
            </CardContent>

            <CardFooter className="flex items-center justify-between gap-2 bg-[var(--app-surface-strong)] py-2.5">
              <Link
                href={`/denemeler/${exam.id}/analiz`}
                className={`${buttonVariants({ variant: "secondary", size: "sm" })} min-h-10 gap-1.5 sm:min-h-9`}
              >
                <BarChart3 className="size-3.5" aria-hidden="true" />
                Analiz
              </Link>
              <div className="flex items-center gap-1">
                <Link
                  href={`/denemeler/${exam.id}/duzenle`}
                  className={`${buttonVariants({ variant: "ghost", size: "sm" })} min-h-10 gap-1.5 sm:min-h-9`}
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  Düzenle
                </Link>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={deleteMutation.isPending}
                  onClick={() => handleDelete(exam.id)}
                  className="min-h-10 gap-1.5 text-[var(--danger)] hover:bg-[var(--danger)]/10 hover:text-[var(--danger)] sm:min-h-9"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  Sil
                </Button>
              </div>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
}
