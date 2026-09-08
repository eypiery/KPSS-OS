/**
 * @fileoverview Production QuestionProvider adapter connecting Game Service to Content Service API.
 * Replaces in-memory mock questions with canonical authored educational questions.
 */

import { HEADER_REQUEST_ID, type GameScope } from "@kpss/contracts";
import { createServiceAuthHeaders } from "@kpss/service-core";
import type { QuestionProvider } from "../domain/question-provider.js";
import type { ServerGameItem } from "../domain/types.js";

export interface ContentQuestionProviderOptions {
  baseUrl: string;
  serviceSecret?: string;
  timeoutMs?: number;
}

export class ContentQuestionProvider implements QuestionProvider {
  private readonly baseUrl: string;
  private readonly serviceSecret?: string;
  private readonly timeoutMs: number;

  constructor(options: ContentQuestionProviderOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.serviceSecret = options.serviceSecret;
    this.timeoutMs = options.timeoutMs ?? 3000;
  }

  public async getQuestionsForScope(
    scope: GameScope,
    count: number,
    runId?: string,
  ): Promise<ServerGameItem[]> {
    const payload = {
      mode: scope.mode,
      subjectSlug: "subjectSlug" in scope ? scope.subjectSlug : undefined,
      topicSlug: "topicSlug" in scope ? scope.topicSlug : undefined,
      count,
      runId,
    };

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [HEADER_REQUEST_ID]: `game-content-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };

    Object.assign(
      headers,
      createServiceAuthHeaders(
        { callerId: "game-api", credential: this.serviceSecret },
        headers,
      ),
    );

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}/v1/internal/game/question-sets`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorJson = await response.json().catch(() => ({}));
        throw new Error(
          (errorJson as { error?: { message?: string } })?.error?.message ||
            `Content API returned status ${response.status}`,
        );
      }

      const data = (await response.json()) as { items: ServerGameItem[] };
      return data.items;
    } finally {
      clearTimeout(timer);
    }
  }

  public async countAvailableQuestions(scope: GameScope): Promise<number> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}/v1/content/catalog`, {
        method: "GET",
        headers,
        signal: controller.signal,
      });

      if (!response.ok) {
        return 0;
      }

      const catalog = (await response.json()) as {
        totalItems: number;
        subjects: { slug: string; itemCount: number; topics: { slug: string; itemCount: number }[] }[];
      };

      if (scope.mode === "karisik") {
        return catalog.totalItems;
      }

      const subject = catalog.subjects.find((s) => s.slug === scope.subjectSlug);
      if (!subject) return 0;

      if (scope.mode === "ders") {
        return subject.itemCount;
      }

      const topic = subject.topics.find((t) => t.slug === scope.topicSlug);
      return topic ? topic.itemCount : 0;
    } catch {
      return 0;
    } finally {
      clearTimeout(timer);
    }
  }
}
