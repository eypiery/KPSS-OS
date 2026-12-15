"use client";

import { useEffect, useMemo, useState } from "react";
import { getExamRemaining, zonedDateTimeToUtcMs, type ExamConfig, type ExamRemaining } from "@/lib/exam-countdown";

/**
 * Her saniye yalnızca bu component tikler (kendi `useState`'i, kendi
 * `setInterval`'ı) — TopBar/AppShell/Sidebar/Dashboard'ı yeniden render
 * etmez. İlk client render'da sunucu/istemci saat uyumsuzluğu yaratmamak
 * için değer `useEffect` içinde (mount sonrası) hesaplanır.
 */
export function ExamCountdown({ examConfig }: { examConfig: ExamConfig | null }) {
  const targetMs = useMemo(
    () => (examConfig ? zonedDateTimeToUtcMs(examConfig.date, examConfig.time, examConfig.timeZone) : null),
    [examConfig],
  );
  const [remaining, setRemaining] = useState<ExamRemaining | null>(null);

  useEffect(() => {
    if (targetMs === null) {
      setRemaining(null);
      return;
    }
    setRemaining(getExamRemaining(targetMs, Date.now()));
    const id = setInterval(() => {
      setRemaining(getExamRemaining(targetMs, Date.now()));
    }, 1000);
    return () => clearInterval(id);
  }, [targetMs]);

  if (!examConfig) {
    return <span className="text-sm font-medium text-muted-foreground">Sınav tarihi tanımlı değil</span>;
  }

  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="hidden min-w-0 sm:block">
        <div className="max-w-40 truncate text-[10px] font-semibold text-muted-foreground uppercase">{examConfig.name}</div>
        <div className="mt-0.5 text-[10px] text-muted-foreground">Sınava kalan</div>
      </div>
      {remaining?.isPast ? (
        <span className="text-sm font-semibold text-[var(--section-accent)]">Sınav günü</span>
      ) : (
        <div className="flex items-baseline gap-1.5" aria-label="Sınava kalan süre">
          <strong className="font-heading text-lg font-semibold text-foreground tabular-nums">
            {remaining?.days ?? "--"}
          </strong>
          <span className="text-[11px] font-semibold text-muted-foreground uppercase">gün</span>
          <span className="hidden font-mono text-xs text-muted-foreground tabular-nums sm:inline">
            {remaining
              ? `${String(remaining.hours).padStart(2, "0")}:${String(remaining.minutes).padStart(2, "0")}:${String(remaining.seconds).padStart(2, "0")}`
              : "--:--:--"}
          </span>
        </div>
      )}
    </div>
  );
}
