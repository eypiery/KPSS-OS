import { sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { deriveDailyMetrics, type PerSubjectMetric } from "@/domain/report";
import { dailyMetrics } from "@/db/schema";

/**
 * Bölüm 8 ilke 1 / RT2-04: `study_sessions` düzenlenir/silinirse ilgili
 * günün `daily_metrics` snapshot'ı ham veriden yeniden türetilir ve
 * `on conflict (user_id, date)` ile upsert edilir. `createStudySession`
 * bunu ÇAĞIRMAZ (Bölüm 20 akışı yalnızca düzeltme/silme akışında snapshot
 * yeniden-türetimi ister; taze kayıtlar S2'nin nightly cron'unda snapshot'lanır).
 *
 * P1-A.1: `import "server-only"` buradan kaldırıldı — `server-only`
 * Next.js/bundler'a özgü bir framework marker'ıdır, application katmanı
 * bunu bilemez (mimari sınır). Gerçek server/client boundary koruması
 * zaten daha uygun katmanlarda vardır: bu fonksiyonu çağıran her adapter
 * ya `"use server"` dosyasıdır (`actions/study-sessions.ts`), ya Route
 * Handler'dır (`app/api/cron/nightly/route.ts` üzerinden `application/
 * cron.ts`), ya da Server Component'tir (`app/(app)/layout.tsx`) —
 * üçü de Next.js'in kendi derleyici garantisiyle zaten sunucu-yalnız.
 * Gerçek DB bağlantı modülleri (`db/client.ts`, `db/rls-client.ts`,
 * `db/pg-client.ts`) kendi `server-only` işaretlerini korur.
 */
/** Yalnızca testler için — `cron.ts`'in `StepMasteryHooks`/`processWorkItems` `closeFn` enjeksiyonuyla aynı desen. Production'da her zaman `undefined`. */
export type ResnapshotDayHooks = { afterLock?: () => Promise<void> };

export async function resnapshotDay(
  tx: RlsTx,
  ownerUserId: string,
  dateInput: string | Date,
  hooks?: ResnapshotDayHooks,
): Promise<void> {
  // `date` sütunları sürücüye göre JS `Date` ya da "YYYY-MM-DD" string olarak
  // gelebilir (postgres.js varsayılan olarak Date döndürür) — burada tek,
  // öngörülebilir bir string biçimine normalize edilir.
  const date =
    dateInput instanceof Date ? dateInput.toISOString().slice(0, 10) : dateInput;

  // P1-G Exit Gate #2 — bu fonksiyon 3 bağımsız yerden (stepSnapshot/cron,
  // updateStudySessionCore, deleteStudySessionCore — ve artık
  // createStudySessionCore/data-import) AYNI (userId, date) için eşzamanlı
  // çağrılabilir. Xact-scope kilit (bu TEK transaction'ı kapsar — her çağıran
  // kendi transaction'ında bu fonksiyonu bir kez çağırır, closeSingleDay'in
  // 6-transaction'a yayılan advisory-lock sorunundan FARKLI, burada güvenli).
  // `resnapshotDay` saf bir "ham veriden yeniden türet" fonksiyonu olduğundan
  // (final rapor "Snapshot Correctness Proof") kilit veri bütünlüğünü değil,
  // her iki taraflı sıralamada da FRESH sonucun yazılmasını garanti eder.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${"daily-metrics:" + ownerUserId + ":" + date}, 0))`,
  );

  // Testler için deterministik race-zorlama noktası — kilit ALINDI, henüz
  // hiçbir ham veri okunmadı. Production'da `hooks` hiç geçilmez.
  await hooks?.afterLock?.();

  const [dayTotals] = await tx.execute<{
    total_questions: number;
    total_correct: number;
    total_wrong: number;
    total_blank: number;
    study_minutes: number;
    per_subject: Record<string, PerSubjectMetric>;
  }>(sql`
    select
      coalesce((select sum(question_count) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as total_questions,
      coalesce((select sum(correct) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as total_correct,
      coalesce((select sum(wrong) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as total_wrong,
      coalesce((select sum(blank) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as total_blank,
      coalesce((select sum(duration_min) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as study_minutes,
      coalesce(
        (select jsonb_object_agg(subject_id, obj) from (
          select subject_id, jsonb_build_object(
            'questionCount', sum(question_count), 'correct', sum(correct), 'wrong', sum(wrong), 'blank', sum(blank)
          ) as obj
          from study_sessions where user_id = ${ownerUserId} and date = ${date}
          group by subject_id
        ) grouped),
        '{}'::jsonb
      ) as per_subject
  `);

  const [dayMeta] = await tx.execute<{
    is_buffer: boolean;
    is_rest_day: boolean;
    phase: string;
  }>(sql`
    select is_buffer, is_rest_day, phase::text as phase
    from program_days where user_id = ${ownerUserId} and date = ${date}
  `);

  const isNeutralDay = dayMeta
    ? dayMeta.is_buffer || dayMeta.is_rest_day || dayMeta.phase === "sinav"
    : false;

  const [taskTotals] = await tx.execute<{
    tasks_total: number;
    tasks_completed: number;
    tasks_carried: number;
    questions_target: number;
  }>(sql`
    select
      count(*)::int as tasks_total,
      count(*) filter (where t.status = 'tamamlandi')::int as tasks_completed,
      count(*) filter (where t.carried_from_task_id is not null)::int as tasks_carried,
      coalesce(sum(t.target_questions) filter (where t.type = 'soru_cozumu'), 0)::int as questions_target
    from tasks t
    join program_days p on p.id = t.program_day_id
    where t.user_id = ${ownerUserId} and p.date = ${date}
  `);

  const yesterday = new Date(`${date}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yesterdayStr = yesterday.toISOString().slice(0, 10);
  const [previousDay] = await tx.execute<{ streak: number }>(sql`
    select streak from daily_metrics where user_id = ${ownerUserId} and date = ${yesterdayStr}
  `);

  const snapshot = deriveDailyMetrics({
    totalQuestions: dayTotals?.total_questions ?? 0,
    totalCorrect: dayTotals?.total_correct ?? 0,
    totalWrong: dayTotals?.total_wrong ?? 0,
    totalBlank: dayTotals?.total_blank ?? 0,
    perSubject: dayTotals?.per_subject ?? {},
    studyMinutes: dayTotals?.study_minutes ?? 0,
    tasksTotal: taskTotals?.tasks_total ?? 0,
    tasksCompleted: taskTotals?.tasks_completed ?? 0,
    tasksCarried: taskTotals?.tasks_carried ?? 0,
    questionsTarget: taskTotals?.questions_target ?? 0,
    reviewsDue: 0,
    reviewsDone: 0,
    isNeutralDay,
    previousStreak: previousDay?.streak ?? 0,
  });

  const values = {
    userId: ownerUserId,
    date,
    totalQuestions: snapshot.totalQuestions,
    totalCorrect: snapshot.totalCorrect,
    totalWrong: snapshot.totalWrong,
    totalBlank: snapshot.totalBlank,
    perSubject: snapshot.perSubject,
    studyMinutes: snapshot.studyMinutes,
    tasksTotal: snapshot.tasksTotal,
    tasksCompleted: snapshot.tasksCompleted,
    tasksCarried: snapshot.tasksCarried,
    reviewsDue: snapshot.reviewsDue,
    reviewsDone: snapshot.reviewsDone,
    isNeutralDay: snapshot.isNeutralDay,
    disciplineScore: snapshot.disciplineScore,
    streak: snapshot.streak,
  };

  await tx
    .insert(dailyMetrics)
    .values(values)
    .onConflictDoUpdate({
      target: [dailyMetrics.userId, dailyMetrics.date],
      set: values,
    });
}
