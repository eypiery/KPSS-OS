/**
 * Bölüm 6.6 — Görev devir kuralları.
 *
 * (1) Devreden görev en fazla 2 kez devredebilir (`carry_count` ≤ 2, DB
 *     kısıtı zaten garanti eder — bkz. tasks.carry_count_check). Üçüncü
 *     sabah devir engellenir; Insight Engine uyarısı S4'e aittir, burada
 *     yalnızca "devir engellendi" sinyali üretilir.
 * (2) `soru_cozumu` görevleri kısmi tamamlanabilir: gerçekleşen soru
 *     (bağlı session'ların SUM'ı, RT2-05) hedefin altındaysa yalnızca
 *     kalan miktar devreder.
 * (3) Devir tekilliği (RT2-06) veritabanı seviyesinde partial unique index
 *     ile korunur (tasks_carry_uniqueness); bu saf modül onu yeniden
 *     uygulamaz — çağıran taraf (server action/cron) koşullu INSERT kullanır.
 *
 * Dinlenme günü taşıması (RT2-13/21) devirden ayrıdır ve **tavan-muaftır**:
 * ilan edilen günün tüm bekleyen görevleri, `carry_count`'a bakılmaksızın
 * ertesi güne toplu taşınır.
 */

export type TaskType =
  | "konu_calisma"
  | "soru_cozumu"
  | "tekrar"
  | "deneme"
  | "deneme_analizi"
  | "yanlis_analizi";

export type TaskStatus = "bekliyor" | "tamamlandi" | "devredildi" | "iptal";

export type CarryDecision =
  | { action: "no_carry" }
  | { action: "carry_blocked" }
  | { action: "carry"; targetQuestions: number | null };

export function decideTaskCarry(task: {
  status: TaskStatus;
  type: TaskType;
  carryCount: number;
  targetQuestions: number | null;
  completedQuestions: number;
}): CarryDecision {
  if (task.status === "tamamlandi" || task.status === "iptal") {
    return { action: "no_carry" };
  }

  if (task.type === "soru_cozumu" && task.targetQuestions !== null) {
    const remaining = task.targetQuestions - task.completedQuestions;
    if (remaining <= 0) {
      return { action: "no_carry" };
    }
    if (task.carryCount >= 2) {
      return { action: "carry_blocked" };
    }
    return { action: "carry", targetQuestions: remaining };
  }

  if (task.carryCount >= 2) {
    return { action: "carry_blocked" };
  }

  return { action: "carry", targetQuestions: task.targetQuestions };
}

/**
 * Dinlenme günü ilanında (declareRestDay) hangi görevlerin ertesi güne
 * taşınacağını belirler — carry_count tavanından bağımsızdır (tavan-muaf).
 */
export function shouldMoveForRestDay(status: TaskStatus): boolean {
  return status === "bekliyor";
}
