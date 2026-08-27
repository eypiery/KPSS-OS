/**
 * @fileoverview Provider Seam Adapters for Planner dependencies.
 * Decouples Planner from direct database queries into other domains (Content, Settings, Progress).
 */

import type {
  IPlannerContentProvider,
  IPlannerProgressProvider,
  IPlannerSettingsProvider,
} from "../domain/types.js";

export class CanonicalPlannerContentProvider implements IPlannerContentProvider {
  private readonly subjectMap = new Map<string, string>([
    ["Türkçe", "turkce-uuid-stub"],
    ["Matematik", "matematik-uuid-stub"],
    ["Tarih", "tarih-uuid-stub"],
    ["Coğrafya", "cografya-uuid-stub"],
    ["Vatandaşlık", "vatandaslik-uuid-stub"],
    ["Güncel Bilgiler", "guncel-uuid-stub"],
  ]);

  async resolveSubjectId(name: string): Promise<string | null> {
    return this.subjectMap.get(name) ?? null;
  }

  async resolveTopicId(subjectName: string, topicKey: string): Promise<string | null> {
    return `${subjectName}::${topicKey}-uuid-stub`;
  }
}

export class InMemoryPlannerSettingsProvider implements IPlannerSettingsProvider {
  public defaultSettingsEnsured = false;

  async ensureDefaultSettings(_authToken: string): Promise<void> {
    void _authToken;
    this.defaultSettingsEnsured = true;
  }
}

export class InMemoryPlannerProgressProvider implements IPlannerProgressProvider {
  private readonly counts = new Map<string, number>();

  setTaskCount(taskId: string, count: number): void {
    this.counts.set(taskId, count);
  }

  async getTaskQuestionCount(_userId: string, taskId: string): Promise<number> {
    void _userId;
    return this.counts.get(taskId) ?? 0;
  }

  async getBatchTaskQuestionCounts(
    _userId: string,
    taskIds: string[],
  ): Promise<Map<string, number>> {
    void _userId;
    const result = new Map<string, number>();
    for (const id of taskIds) {
      result.set(id, this.counts.get(id) ?? 0);
    }
    return result;
  }
}
