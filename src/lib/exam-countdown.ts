/**
 * Bir sınavın geri sayım için ihtiyaç duyduğu tüm bilgiler. `settings` şeması
 * şu an yalnızca `exam_date` (saat/isim/dilim yok) tuttuğundan `name`/`time`/
 * `timeZone` aşağıdaki `DEFAULT_EXAM_*` sabitlerinden geliyor — ama tip ve
 * tüketen kod (`ExamCountdown`, `getExamRemaining`) baştan itibaren tam bir
 * `ExamConfig` bekler. Şemaya `exam_name`/`exam_time`/`exam_time_zone`
 * kolonları eklendiğinde tek değişiklik noktası `buildExamConfig`'in
 * `overrides` argümanına bu kolonları geçirmek olur; `ExamCountdown` ve
 * TopBar/AppShell/layout katmanları hiç değişmez.
 */
export type ExamConfig = {
  name: string;
  date: string;
  time: string;
  timeZone: string;
};

export const DEFAULT_EXAM_NAME = "KPSS Ön Lisans 2026";
export const DEFAULT_EXAM_TIME = "10:00:00";
export const DEFAULT_EXAM_TIME_ZONE = "Europe/Istanbul";

/**
 * `examDate` (DB'den gelen tek gerçek alan) + varsayılan/override ad-saat-dilim
 * bilgisinden tam bir `ExamConfig` üretir. `examDate` yoksa (ör. seed henüz
 * çalışmadı) `null` döner — çağıran taraf countdown'u hiç göstermez.
 */
export function buildExamConfig(
  examDate: string | null,
  overrides?: Partial<Omit<ExamConfig, "date">>,
): ExamConfig | null {
  if (!examDate) return null;
  return {
    name: overrides?.name ?? DEFAULT_EXAM_NAME,
    date: examDate,
    time: overrides?.time ?? DEFAULT_EXAM_TIME,
    timeZone: overrides?.timeZone ?? DEFAULT_EXAM_TIME_ZONE,
  };
}

/** Verilen UTC anında `timeZone`'un o an geçerli UTC ofsetini (ms) döner. */
function getTimeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const map: Record<string, string> = {};
  for (const part of parts) map[part.type] = part.value;
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour),
    Number(map.minute),
    Number(map.second),
  );
  return asUtc - utcMs;
}

/**
 * "2026-10-04" + "10:00:00" (Europe/Istanbul) -> UTC epoch ms. Sabit ofsetli
 * saat dilimlerinde tek geçişte, DST geçişli dilimlerde iki-üç geçişte
 * yakınsayan sabit-nokta yöntemi (yaz saati hatası üretmez, IST şu an
 * sabit UTC+3 olsa da genel ve dilim-bağımsız kalır).
 */
export function zonedDateTimeToUtcMs(dateStr: string, timeStr: string, timeZone: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm, ss] = timeStr.split(":").map(Number);
  const localAsUtc = Date.UTC(y, m - 1, d, hh, mm, ss ?? 0);
  let guess = localAsUtc;
  for (let i = 0; i < 3; i++) {
    const offset = getTimeZoneOffsetMs(guess, timeZone);
    guess = localAsUtc - offset;
  }
  return guess;
}

export type ExamRemaining = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isPast: boolean;
};

export function getExamRemaining(targetMs: number, nowMs: number): ExamRemaining {
  const isPast = targetMs <= nowMs;
  const totalSeconds = Math.floor(Math.max(0, targetMs - nowMs) / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    isPast,
  };
}
