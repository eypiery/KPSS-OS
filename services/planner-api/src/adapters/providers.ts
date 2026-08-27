/**
 * @fileoverview Provider Seam Adapters for Planner dependencies.
 * Decouples Planner from direct database queries into other domains (Content, Settings, Progress).
 * Real HTTP providers forward authenticated JWT without trusting client userId.
 */

import { createHash } from "node:crypto";
import { HEADER_REQUEST_ID } from "@kpss/contracts";
import type {
  IPlannerContentProvider,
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
  constructor(private readonly progressApiBaseUrl: string) {
    if (!progressApiBaseUrl) {
      throw new Error("HttpPlannerProgressProvider requires progressApiBaseUrl");
    }
  }

  async getTaskQuestionCount(
    _userId: string,
    taskId: string,
    authToken?: string,
  ): Promise<number> {
    const url = `${this.progressApiBaseUrl.replace(/\/$/, "")}/v1/study-sessions/tasks/${encodeURIComponent(taskId)}/total-questions`;
    const headers: Record<string, string> = {
      [HEADER_REQUEST_ID]: `planner_fwd_${Date.now()}`,
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const res = await fetch(url, { headers });
    if (!res.ok) {
      if (res.status === 404) return 0;
      throw new Error(`Progress API getTaskQuestionCount failed [${res.status}]`);
    }

    const data = (await res.json()) as { totalQuestions?: number };
    return Number(data?.totalQuestions ?? 0);
  }

  async getBatchTaskQuestionCounts(
    _userId: string,
    taskIds: string[],
    authToken?: string,
  ): Promise<Map<string, number>> {
    if (taskIds.length === 0) return new Map();

    const url = `${this.progressApiBaseUrl.replace(/\/$/, "")}/v1/study-sessions/tasks/batch-total-questions`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [HEADER_REQUEST_ID]: `planner_fwd_${Date.now()}`,
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ taskIds }),
    });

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
 * Deterministic RFC-4122-shaped UUID derived from a stable seed. Used as a
 * stand-in for real Content service subject/topic IDs until an HTTP Content
 * provider exists; the value is a valid `uuid` so it persists into the Planner
 * DB's `subject_id` / `topic_id` columns without a schema-type compromise.
 */
function deterministicContentUuid(seed: string): string {
  const hex = createHash("sha1").update(seed).digest("hex").slice(0, 32).split("");
  hex[12] = "5";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}

export class CanonicalPlannerContentProvider implements IPlannerContentProvider {
  async resolveSubjectId(name: string): Promise<string | null> {
    if (!name) return null;
    return deterministicContentUuid(`subject:${name}`);
  }

  async resolveTopicId(subjectName: string, topicKey: string): Promise<string | null> {
    if (!subjectName || !topicKey) return null;
    return deterministicContentUuid(`topic:${subjectName}::${topicKey}`);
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
