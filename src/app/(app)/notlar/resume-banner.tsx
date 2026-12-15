"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bookmark } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getSubjectLabel } from "./labels";
import { readProgress, type ReadingProgress } from "./reading-progress-storage";
import { formatTopicSlugLabel } from "./subject-meta";

/**
 * "Kaldığın yerden devam et" bandı. Sunucu tarafında bilinemez (localStorage
 * istemciye özel) — bu yüzden yalnızca mount sonrası, varsa render edilir.
 * Otomatik yönlendirme yapılmaz (kullanıcı bilinçli tıklar); stale bir
 * konu silinmişse tıklayınca zaten global not-found.tsx devreye girer.
 */
export function ResumeBanner() {
  const [progress, setProgress] = useState<ReadingProgress | null>(null);

  useEffect(() => {
    setProgress(readProgress());
  }, []);

  if (!progress) return null;

  const subjectLabel = getSubjectLabel(progress.dersSlug);
  const topicLabel = formatTopicSlugLabel(progress.konuSlug);

  return (
    <section
      aria-label="Kaldığın çalışma notu"
      className="flex flex-col justify-between gap-4 rounded-xl border-l-2 border-l-[var(--section-accent)] bg-card p-4 ring-1 ring-[var(--app-soft-line)] sm:flex-row sm:items-center sm:px-5"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--app-surface-subtle)] text-[var(--section-accent)]">
          <Bookmark className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[var(--section-accent)]">Son açık çalışma</p>
          <p className="mt-0.5 truncate text-sm font-medium text-foreground">
            {subjectLabel} · {topicLabel}
          </p>
        </div>
      </div>

      <Link
        href={`/notlar/${progress.dersSlug}/${progress.konuSlug}`}
        className={`${buttonVariants({ variant: "default", size: "default" })} min-h-11 shrink-0 sm:min-h-9`}
      >
        <span>Kaldığın yerden devam et</span>
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </section>
  );
}
