/**
 * @fileoverview Content dependency seam adapter for Settings Service.
 * Provides canonical subject weights for proportional target-net computation
 * without direct access to Core subjects/topics database tables.
 */

import type { ISettingsContentProvider, SubjectWeight } from "../domain/types.js";

/**
 * Authoritative KPSS General Ability & General Culture canonical subject weights.
 * Total: 30 + 30 + 27 + 18 + 9 + 6 = 120 questions.
 */
export const CANONICAL_KPSS_SUBJECT_WEIGHTS: readonly SubjectWeight[] = [
  { id: "turkce", name: "Türkçe", examQuestionCount: 30 },
  { id: "matematik", name: "Matematik", examQuestionCount: 30 },
  { id: "tarih", name: "Tarih", examQuestionCount: 27 },
  { id: "cografya", name: "Coğrafya", examQuestionCount: 18 },
  { id: "vatandaslik", name: "Vatandaşlık", examQuestionCount: 9 },
  { id: "guncel", name: "Güncel Bilgiler", examQuestionCount: 6 },
] as const;

export class CanonicalContentProvider implements ISettingsContentProvider {
  constructor(private readonly customWeights?: readonly SubjectWeight[]) {}

  async getSubjectWeights(): Promise<SubjectWeight[]> {
    return [...(this.customWeights ?? CANONICAL_KPSS_SUBJECT_WEIGHTS)];
  }
}
