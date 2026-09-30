package dev.kpssos.platform.preparation;

/**
 * The legacy datasets whose rows PROVE a learner has KPSS learner-state (MIGRATION_ROADMAP §M6
 * "Current Database Inventory" and §M18.1). M13.4 creates a baseline Preparation for "each
 * existing learner with KPSS learner-state" and validates "every learner with any learner-state
 * has exactly one migrated Preparation" — so state evidence, not account existence, is the test.
 *
 * <p>Deliberately NOT here: {@code auth.users} and {@code profiles} (an account, not a learner —
 * an account with no learner-state gets no Preparation, and nothing is fabricated for it),
 * settings / preferences, derived insight and daily-metric rows, and content tables. Those do
 * not establish that a learner ever used KPSS-OS.
 *
 * <p>This enum only LABELS which datasets held state for a learner. Preparation never reads any
 * of these tables and never migrates their rows — they are Learning / Planner / Assessment data
 * (§M18.3, M19, M20), moved in a later wave.
 */
public enum LegacyLearnerStateDataset {
  // Learning (progress-api)
  USER_TOPIC_PROGRESS,
  STUDY_SESSIONS,
  WRONG_ANSWERS,
  SR_ITEMS,
  SR_REVIEWS,
  // Planner (planner-api)
  PROGRAM_DAYS,
  TASKS,
  // Assessment (exams-api)
  EXAMS,
  EXAM_SUBJECT_RESULTS,
  EXAM_TOPIC_RESULTS
}
