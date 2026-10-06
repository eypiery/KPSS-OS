// Turkish copy for the dashboard. The bridge protocol (control codes, outcomes, event names) stays English — it is a
// contract tested on its own — and the UI translates it here. Technical words the team uses as-is (slice, task,
// handoff, review, cooldown, retry, commit, worker, BLOCKED…) are kept in English on purpose.
import type { ControlAction, ControlOutcome, RejectCode } from "../../shared/control";
import type { NextAction, Snapshot } from "../../shared/snapshot";

export const STATUS_TR: Record<Snapshot["supervisor"]["status"], string> = {
  RUNNING: "ÇALIŞIYOR",
  STARTING: "BAŞLIYOR",
  PAUSED: "DURAKLADI",
  BLOCKED: "BLOCKED",
  STOPPED: "DURDU",
  IDLE: "BOŞTA",
  UNKNOWN: "BİLİNMİYOR",
};

export const NEXT_KIND_TR: Record<NextAction["kind"], string> = {
  BLOCKED: "BLOCKED",
  STOPPING: "DURUYOR",
  STOPPED: "DURDU",
  PAUSED: "DURAKLADI",
  STARTING: "BAŞLIYOR",
  COOLDOWN: "COOLDOWN",
  WAITING_FOR_PROVIDER: "PROVIDER BEKLENİYOR",
  LEAD_REVIEW: "MANAGER KARARI",
  PIPELINE: "PIPELINE",
  DISCOVERING: "KEŞİF",
  PLANNING: "PLANLAMA",
  RETRY_SCHEDULED: "RETRY",
  QUEUE_EMPTY: "KUYRUK BOŞ",
  READY_TO_CONTINUE: "DEVAM EDEBİLİR",
  WAITING_FOR_USER: "SİZİ BEKLİYOR",
  IDLE: "BOŞTA",
};

export const ACTION_TR: Record<ControlAction, string> = { continue: "DEVAM ET", stop: "GÜVENLİ DURDUR", status: "DURUM" };

export const REJECT_TR: Record<RejectCode, { headline: string; reason: string }> = {
  CONTROL_UNAVAILABLE: { headline: "KONTROL KULLANILAMIYOR", reason: "Kontrol yüzeyi bu oturumda kapalı." },
  BAD_REQUEST: { headline: "GEÇERSİZ İSTEK", reason: "İstek yalnızca onay nesnesi olabilir; başka hiçbir şey kabul edilmez." },
  ALREADY_RUNNING: { headline: "ZATEN ÇALIŞIYOR", reason: "Supervisor zaten çalışıyor." },
  ALREADY_STARTING: { headline: "ZATEN BAŞLIYOR", reason: "Supervisor zaten başlıyor." },
  CONTINUE_IN_PROGRESS: { headline: "DEVAM ET SÜRÜYOR", reason: "Bir DEVAM ET isteği supervisor'ı hâlâ başlatıyor." },
  STOP_ALREADY_REQUESTED: { headline: "DURDURMA ZATEN İSTENDİ", reason: "Güvenli durdurma zaten istendi." },
  NOTHING_TO_STOP: { headline: "DURDURULACAK BİR ŞEY YOK", reason: "Çalışan supervisor ya da runner yok." },
  STATUS_ALREADY_RUNNING: { headline: "DURUM ZATEN OKUNUYOR", reason: "agents:status zaten çalışıyor." },
  TOO_SOON: { headline: "ÇOK ERKEN", reason: "agents:status az önce çalıştı." },
  SOURCE_OFFLINE: { headline: "KAYNAK ÇEVRİMDIŞI", reason: "Orkestrasyon kaynağı okunamıyor." },
  TASKS_BLOCKED: { headline: "BLOCKED GÖREV VAR", reason: "Kuyrukta BLOCKED görev var: önce karar verin (agents:unblock, CLI)." },
  POLICY_DISABLED: { headline: "CONTINUOUS MOD KAPALI", reason: "Sahibi continuous modu kapattı (authorization.json)." },
  BLOCKER_NOT_ACKNOWLEDGED: { headline: "ENGEL ONAYLANMADI", reason: "Son oturum BLOCKED: engelin çözüldüğünü onaylayın." },
};

export const OUTCOME_TR: Record<ControlOutcome, string> = {
  SAFE_FOR_HUMAN_TAKEOVER: "İNSAN DEVRALABİLİR (SAFE FOR HUMAN TAKEOVER)",
  NOT_YET_SAFE: "HENÜZ GÜVENLİ DEĞİL",
  STILL_WINDING_DOWN: "HÂLÂ KAPANIYOR",
  SUPERVISOR_STARTED: "SUPERVISOR BAŞLADI",
  SUPERVISOR_ALREADY_RUNNING: "SUPERVISOR ZATEN ÇALIŞIYOR",
  SUPERVISOR_DID_NOT_REPORT: "SUPERVISOR RAPOR VERMEDİ",
  REFUSED_BY_ORCHESTRATOR: "ORKESTRATÖR REDDETTİ",
  STATUS_REPORTED: "DURUM OKUNDU",
  EXITED: "BİTTİ",
};

/** A control response's headline/message in Turkish (by code; the raw English stays in the audit trail). */
export function controlFeedbackTr(r: { accepted: boolean; action: ControlAction; code: string | null; headline: string; message: string | null }): { headline: string; message: string | null } {
  if (r.accepted) return { headline: `${ACTION_TR[r.action]} KABUL EDİLDİ`, message: r.message ? r.message.replace(/^Running /, "Çalıştırılıyor: ") : null };
  const t = r.code && r.code in REJECT_TR ? REJECT_TR[r.code as RejectCode] : null;
  return t ? { headline: t.headline, message: t.reason } : { headline: r.headline, message: r.message };
}

/** An availability reason (button tooltip) in Turkish. */
export function reasonTr(code: string | null, fallback: string | null): string | null {
  return code && code in REJECT_TR ? REJECT_TR[code as RejectCode].reason : fallback;
}
