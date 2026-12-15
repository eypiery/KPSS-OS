import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getDenemelerData } from "./data";
import { ExamListClient } from "./exam-list-client";

/** Bölüm 6.9/15.5 — Deneme Merkezi: tüm denemelerin listesi. */
export default async function DenemelerPage() {
  const { exams } = await getDenemelerData();

  return (
    <div className="app-page flex flex-col gap-7">
      <header className="flex flex-col gap-5 border-b border-[var(--app-line)] pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="app-eyebrow">Performans merkezi</p>
          <h1 className="app-page-heading mt-3">Sınav baskısını veriye dönüştür.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            Her deneme, sıradaki çalışma kararını keskinleştiren bir ölçüm.
          </p>
        </div>
        <Link
          href="/denemeler/yeni"
          data-primary-action
          className={`${buttonVariants({ variant: "default", size: "lg" })} min-h-11 w-fit shrink-0`}
        >
          <Plus className="size-4" aria-hidden="true" />
          Deneme ekle
        </Link>
      </header>
      <ExamListClient initialExams={exams} />
    </div>
  );
}
