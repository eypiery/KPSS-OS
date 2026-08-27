/**
 * @fileoverview Question Provider port abstraction for Game Service.
 * Canonical question authority remains CORE; this port defines how Game Service consumes questions.
 */

import type { GameScope } from "@kpss/contracts";
import type { ServerGameItem } from "./types.js";

export interface QuestionProvider {
  /**
   * Retrieves a deterministic set of game questions for the given scope and count.
   */
  getQuestionsForScope(scope: GameScope, count: number): Promise<ServerGameItem[]>;

  /**
   * Counts available questions within the specified scope.
   */
  countAvailableQuestions(scope: GameScope): Promise<number>;
}

/**
 * In-memory mock question provider for tests and standalone service development.
 */
export class MockQuestionProvider implements QuestionProvider {
  private readonly items: ServerGameItem[] = [];

  constructor(initialItems?: ServerGameItem[]) {
    if (initialItems) {
      this.items = [...initialItems];
    }
  }

  public registerItem(item: ServerGameItem): void {
    this.items.push(item);
  }

  public async countAvailableQuestions(scope: GameScope): Promise<number> {
    return this.filterByScope(scope).length;
  }

  public async getQuestionsForScope(
    scope: GameScope,
    count: number
  ): Promise<ServerGameItem[]> {
    const filtered = this.filterByScope(scope);
    return filtered.slice(0, count);
  }

  private filterByScope(scope: GameScope): ServerGameItem[] {
    if (scope.mode === "karisik") {
      return this.items;
    }
    if (scope.mode === "ders") {
      return this.items.filter((item) => item.subjectSlug === scope.subjectSlug);
    }
    if (scope.mode === "konu") {
      return this.items.filter(
        (item) => item.subjectSlug === scope.subjectSlug && item.topicSlug === scope.topicSlug
      );
    }
    return this.items;
  }
}
