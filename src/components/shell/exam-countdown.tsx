"use client";

import { useEffect, useMemo, useState } from "react";
import { getExamRemaining, zonedDateTimeToUtcMs, type ExamConfig, type ExamRemaining } from "@/lib/exam-countdown";

function CountdownBox({ value, label }: { value: number | null; label: string }) {
  return (
    <div className="flex min-w-9 flex-col items-center gap-0.5 rounded-lg border border-border bg-muted/50 px-1.5 py-1">
      <span className="text-sm leading-none font-semibold tabular-nums">
        {value === null ? "--" : String(value).padStart(2, "0")}
      </span>
      <span className="text-[9px] leading-none font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </span>
    </div>
  );
}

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
    <div className="flex items-center gap-2">
      <span className="hidden truncate text-sm font-medium sm:inline">{examConfig.name}</span>
      {remaining?.isPast ? (
        <span className="text-sm font-medium text-primary">Sınav günü</span>
      ) : (
        <div className="flex items-center gap-1">
          <CountdownBox value={remaining?.days ?? null} label="Gün" />
          <CountdownBox value={remaining?.hours ?? null} label="Saat" />
          <CountdownBox value={remaining?.minutes ?? null} label="Dak" />
          <CountdownBox value={remaining?.seconds ?? null} label="San" />
        </div>
      )}
    </div>
  );
}
