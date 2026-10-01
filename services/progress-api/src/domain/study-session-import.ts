/**
 * @fileoverview importBackup — study-session input validation and the typed
 * ownership-conflict outcome (W4-A).
 *
 * `PUT /v1/progress/import` replaces the learner's state with a backup. Before W4-A
 * the study-session part of the payload was never validated and an imported
 * `studySession.id` that already belonged to ANOTHER learner was silently
 * REASSIGNED (`ON CONFLICT (id) DO UPDATE SET user_id = EXCLUDED.user_id`). A
 * learner-scoped stream cannot stay correct if a session id can change owners, so:
 *
 *   - the incoming sessions are validated against the SAME field domain the
 *     `study.session.changed` v1 contract and the snapshot carry (a state the
 *     contract cannot represent is rejected up front, before any mutation); and
 *   - a session id owned by another learner rejects the WHOLE import
 *     ({@link createStudySessionOwnershipConflictError}). The error carries no
 *     other learner's data and echoes no identifier.
 *
 * Duplicate ids inside one payload are NOT rejected here: the existing behaviour
 * is deterministic (sequential, array order — the later occurrence's fields win
 * while the first occurrence's `created_at` is kept) and is pinned by tests.
 */

import {
  ServiceError,
  createBadRequestError,
  isStudySessionChangedCurriculumKey,
  isStudySessionIsoDate,
} from "@kpss/contracts";

/** The stable detail code of the ownership-conflict outcome. */
export const STUDY_SESSION_OWNERSHIP_CONFLICT_CODE = "STUDY_SESSION_OWNERSHIP_CONFLICT" as const;

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const SMALLINT_MAX = 32767;

/** The typed rejection: an imported session id already belongs to another learner. */
export function createStudySessionOwnershipConflictError(): ServiceError {
  const message =
    "İçe aktarma reddedildi: yedekteki bir çalışma kaydı kimliği başka bir kullanıcıya ait. Hiçbir veri değiştirilmedi.";
  return new ServiceError({
    code: "CONFLICT",
    statusCode: 409,
    message,
    details: [{ code: STUDY_SESSION_OWNERSHIP_CONFLICT_CODE, message }],
  });
}

function isSmallInt(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= SMALLINT_MAX;
}

/**
 * Validate the `studySessions` array of an import payload. Returns the ids the
 * payload supplies (lower-cased) for the ownership preflight; a session without an
 * id gets a server-generated one (existing behaviour). Throws a BAD_REQUEST
 * ServiceError (no value is echoed) for anything the contract cannot represent.
 */
export function validateImportedStudySessions(input: unknown): { providedIds: string[] } {
  if (input === undefined || input === null) return { providedIds: [] };
  if (!Array.isArray(input)) {
    throw createBadRequestError("Geçersiz yedek verisi: studySessions bir dizi olmalıdır.");
  }
  const providedIds: string[] = [];
  input.forEach((raw, index) => {
    const bad = (): never => {
      throw createBadRequestError(`Geçersiz yedek verisi: studySessions[${index}] geçersiz.`);
    };
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return bad();
    const ss = raw as Record<string, unknown>;
    if (ss.id) {
      if (typeof ss.id !== "string" || !UUID_RE.test(ss.id)) return bad();
      providedIds.push(ss.id.toLowerCase());
    }
    if (!isStudySessionIsoDate(ss.date)) return bad();
    if (!isStudySessionChangedCurriculumKey(ss.subjectId)) return bad();
    if (!isStudySessionChangedCurriculumKey(ss.topicId)) return bad();
    if (!isSmallInt(ss.questionCount) || !isSmallInt(ss.correct) || !isSmallInt(ss.wrong) || !isSmallInt(ss.blank)) {
      return bad();
    }
    if (ss.correct + ss.wrong + ss.blank !== ss.questionCount) return bad();
    if (ss.durationMin !== undefined && ss.durationMin !== null && !isSmallInt(ss.durationMin)) return bad();
  });
  return { providedIds };
}
