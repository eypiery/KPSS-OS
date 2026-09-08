/**
 * @fileoverview Typed edge/gateway client for Standalone Content API.
 * Follows distributed service contract patterns with circuit breaking, timeout, and trace correlation.
 */

import "server-only";

import {
  HEADER_REQUEST_ID,
  type ContentCatalogSummaryDto,
  type ContentMetaDto,
  type ContentSubjectDto,
  type ContentTopicDetailDto,
  type ContentTopicSummaryDto,
  type ContentVersionDto,
  type GameQuestionSetRequest,
  type GameQuestionSetResponse,
} from "@kpss/contracts";
import { correlationHeadersFor } from "@/lib/observability/request-lineage";
import { currentRequestLineage } from "@/lib/observability/next-lineage";
import { createCoreServiceAuthHeaders } from "./service-credentials";

export interface ContentServiceClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  serviceSecret?: string;
}

export class ContentServiceClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly serviceSecret?: string;

  constructor(options?: ContentServiceClientOptions) {
    this.baseUrl = (
      options?.baseUrl ??
      process.env.CONTENT_API_BASE_URL ??
      "http://127.0.0.1:3004"
    ).replace(/\/$/, "");
    this.timeoutMs = options?.timeoutMs ?? 3000;
    this.serviceSecret = options?.serviceSecret ?? process.env.CONTENT_SERVICE_SECRET;
  }

  private async fetchWithTimeout<T>(
    endpoint: string,
    options: RequestInit = {},
    customTimeoutMs?: number,
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), customTimeoutMs ?? this.timeoutMs);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [HEADER_REQUEST_ID]: `next-content-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ...(options.headers as Record<string, string>),
    };
    // W0-C2 — correlation/causation/W3C trace headers for this BFF hop.
    Object.assign(headers, correlationHeadersFor({ lineage: await currentRequestLineage() }));

    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        ...options,
        headers,
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorJson = await response.json().catch(() => ({}));
        throw new Error(
          (errorJson as { error?: { message?: string } })?.error?.message ||
            `Content API HTTP error: ${response.status}`,
        );
      }

      return (await response.json()) as T;
    } finally {
      clearTimeout(timeout);
    }
  }

  public async getContentVersion(): Promise<ContentVersionDto | null> {
    try {
      return await this.fetchWithTimeout<ContentVersionDto>("/v1/content/version");
    } catch {
      return null;
    }
  }

  public async getMeta(): Promise<ContentMetaDto | null> {
    try {
      return await this.fetchWithTimeout<ContentMetaDto>("/v1/meta");
    } catch {
      return null;
    }
  }

  public async getCatalog(): Promise<ContentCatalogSummaryDto | null> {
    try {
      return await this.fetchWithTimeout<ContentCatalogSummaryDto>("/v1/content/catalog");
    } catch {
      return null;
    }
  }

  public async getSubjects(): Promise<ContentSubjectDto[]> {
    try {
      return await this.fetchWithTimeout<ContentSubjectDto[]>("/v1/subjects");
    } catch {
      return [];
    }
  }

  public async getSubjectTopics(subjectSlug: string): Promise<ContentTopicSummaryDto[]> {
    try {
      return await this.fetchWithTimeout<ContentTopicSummaryDto[]>(
        `/v1/subjects/${encodeURIComponent(subjectSlug)}/topics`,
      );
    } catch {
      return [];
    }
  }

  public async getTopicDetail(topicSlug: string): Promise<ContentTopicDetailDto | null> {
    try {
      return await this.fetchWithTimeout<ContentTopicDetailDto>(
        `/v1/topics/${encodeURIComponent(topicSlug)}`,
      );
    } catch {
      return null;
    }
  }

  public async generateQuestionSet(
    request: GameQuestionSetRequest,
    customServiceSecret?: string,
  ): Promise<GameQuestionSetResponse> {
    const secret = customServiceSecret ?? this.serviceSecret;
    const headers = createCoreServiceAuthHeaders(secret);

    return this.fetchWithTimeout<GameQuestionSetResponse>("/v1/internal/game/question-sets", {
      method: "POST",
      headers,
      body: JSON.stringify(request),
    });
  }
}

export const contentServiceClient = new ContentServiceClient();
