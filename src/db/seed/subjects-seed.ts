/**
 * The S0 six-subject global catalogue seed (Bölüm 3.1). The ONLY source of the Core `subjects` rows;
 * `index.ts` writes it. Kept in its own side-effect-free module so the W3-N4 cross-runtime drift test
 * (`src/test/w3-curriculum-drift.test.ts`) can compare it with the Spring Exam Catalog resource and the
 * generated `@kpss/curriculum` projection.
 */
export const SUBJECTS_SEED = [
  { name: "Türkçe", category: "gy" as const, examQuestionCount: 30, color: "blue", sortOrder: 1 },
  { name: "Matematik", category: "gy" as const, examQuestionCount: 30, color: "violet", sortOrder: 2 },
  { name: "Tarih", category: "gk" as const, examQuestionCount: 27, color: "amber", sortOrder: 3 },
  { name: "Coğrafya", category: "gk" as const, examQuestionCount: 18, color: "emerald", sortOrder: 4 },
  { name: "Vatandaşlık", category: "gk" as const, examQuestionCount: 9, color: "rose", sortOrder: 5 },
  { name: "Güncel Bilgiler", category: "gk" as const, examQuestionCount: 6, color: "cyan", sortOrder: 6 },
] as const;
