/**
 * @fileoverview Provider Seam Adapters for Planner dependencies.
 * Decouples Planner from direct database queries into other domains (Content, Settings, Progress).
 * Real HTTP providers forward authenticated JWT without trusting client userId.
 */

import { HEADER_REQUEST_ID } from "@kpss/contracts";
import { hasTopic, resolveSubjectKey } from "@kpss/curriculum";
import { createServiceAuthHeaders } from "@kpss/service-core";
import type {
  IPlannerCurriculumProvider,
  IPlannerProgressProvider,
  IPlannerSettingsProvider,
} from "../domain/types.js";

// ============================================================================
// REAL HTTP PROVIDERS (PRODUCTION RUNTIME)
// ============================================================================

export class HttpPlannerSettingsProvider implements IPlannerSettingsProvider {
  constructor(private readonly settingsApiBaseUrl: string) {
    if (!settingsApiBaseUrl) {
      throw new Error("HttpPlannerSettingsProvider requires settingsApiBaseUrl");
    }
  }

  async ensureDefaultSettings(authToken: string): Promise<void> {
    if (!authToken) {
      throw new Error("HttpPlannerSettingsProvider.ensureDefaultSettings requires authToken");
    }

    const url = `${this.settingsApiBaseUrl.replace(/\/$/, "")}/v1/settings/default`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
        [HEADER_REQUEST_ID]: `planner_fwd_${Date.now()}`,
      },
      body: JSON.stringify({}),
    });

    // 200/201 = created/ensured, 409 = already exists (both acceptable)
    if (!res.ok && res.status !== 409) {
      const errorText = await res.text().catch(() => "");
      throw new Error(`Settings API ensureDefaultSettings failed [${res.status}]: ${errorText}`);
    }
  }
}

export class HttpPlannerProgressProvider implements IPlannerProgressProvider {
  constructor(
    private readonly progressApiBaseUrl: string,
    /** Presented as `x-service-auth` for system/cron flows that have no user JWT. */
    private readonly progressServiceSecret?: string,
  ) {
    if (!progressApiBaseUrl) {
      throw new Error("HttpPlannerProgressProvider requires progressApiBaseUrl");
    }
  }

  private base(): string {
    return this.progressApiBaseUrl.replace(/\/$/, "");
  }

  async getTaskQuestionCount(
    userId: string,
    taskId: string,
    authToken?: string,
  ): Promise<number> {
    const counts = await this.getBatchTaskQuestionCounts(userId, [taskId], authToken);
    return counts.get(taskId) ?? 0;
  }

  async getBatchTaskQuestionCounts(
    userId: string,
    taskIds: string[],
    authToken?: string,
  ): Promise<Map<string, number>> {
    if (taskIds.length === 0) return new Map();

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [HEADER_REQUEST_ID]: `planner_fwd_${Date.now()}`,
    };

    let url: string;
    let body: string;
    if (authToken) {
      url = `${this.base()}/v1/study-sessions/tasks/batch-total-questions`;
      headers.Authorization = `Bearer ${authToken}`;
      body = JSON.stringify({ taskIds });
    } else {
      if (!this.progressServiceSecret) {
        throw new Error(
          "HttpPlannerProgressProvider: no user token and no PROGRESS_SERVICE_SECRET for a system Progress read.",
        );
      }
      url = `${this.base()}/v1/internal/progress/tasks/batch-total-questions`;
      Object.assign(
        headers,
        createServiceAuthHeaders(
          { callerId: "planner-api", credential: this.progressServiceSecret },
          headers,
        ),
      );
      body = JSON.stringify({ userId, taskIds });
    }

    const res = await fetch(url, { method: "POST", headers, body });
    if (!res.ok) {
      throw new Error(`Progress API getBatchTaskQuestionCounts failed [${res.status}]`);
    }

    const data = (await res.json()) as { counts?: Record<string, number> };
    const result = new Map<string, number>();
    if (data?.counts) {
      for (const [id, count] of Object.entries(data.counts)) {
        result.set(id, Number(count));
      }
    }
    return result;
  }
}

// ============================================================================
// CANONICAL / TEST ADAPTERS
// ============================================================================

/**
 * Production curriculum seam — resolves the canonical program's subject/topic
 * references to canonical curriculum identity via the in-process @kpss/curriculum
 * package. No fabricated identifiers, no network, no Content API.
 */
export class CanonicalPlannerCurriculumProvider implements IPlannerCurriculumProvider {
  resolveSubjectKey(subjectName: string): string | null {
    if (!subjectName) return null;
    return resolveSubjectKey(subjectName);
  }

  hasTopic(subjectKey: string, topicKey: string): boolean {
    if (!subjectKey || !topicKey) return false;
    return hasTopic(subjectKey, topicKey);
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

  async getTaskQuestionCount(
    _userId: string,
    taskId: string,
    _authToken?: string,
  ): Promise<number> {
    void _userId;
    void _authToken;
    return this.counts.get(taskId) ?? 0;
  }

  async getBatchTaskQuestionCounts(
    _userId: string,
    taskIds: string[],
    _authToken?: string,
  ): Promise<Map<string, number>> {
    void _userId;
    void _authToken;
    const result = new Map<string, number>();
    for (const id of taskIds) {
      result.set(id, this.counts.get(id) ?? 0);
    }
    return result;
  }
}
