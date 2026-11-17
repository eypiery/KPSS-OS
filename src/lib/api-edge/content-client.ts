/**
 * @fileoverview Typed edge/gateway client for Standalone Content API.
 * Follows distributed service contract patterns with circuit breaking, timeout, and trace correlation.
 */

import "server-only";

import { createHash } from "node:crypto";
import {
  HEADER_REQUEST_ID,
  findForbiddenLearnerKeys,
  type ContentCatalogSummaryDto,
  type ContentMetaDto,
  type ContentSubjectDto,
  type ContentTopicDetailDto,
  type ContentTopicSummaryDto,
  type ContentVersionDto,
  type DeliveryManifestEntry,
  type DeliveryManifestOrigin,
  type GameQuestionSetRequest,
  type GameQuestionSetResponse,
  type KeContentVersionDeliveryArtifact,
} from "@kpss/contracts";
import { correlationHeadersFor } from "@/lib/observability/request-lineage";
import { currentRequestLineage } from "@/lib/observability/next-lineage";
import { createCoreServiceAuthHeaders } from "./service-credentials";

/**
 * W6-F — the public manifest projection served by content-api `GET /v1/content/manifest` (READY public entries only;
 * mirror of `services/content-api/src/routes/delivery.ts` `PublicDeliveryManifest`).
 */
export interface ContentDeliveryManifest {
  generationId: string;
  generationSequence: number;
  createdAt: string;
  origin: DeliveryManifestOrigin;
  studyContentRevision: string | null;
  entries: DeliveryManifestEntry[];
}

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

function sha256HexOfText(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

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

  /**
   * W6-F — GET a delivery-route representation as raw text (the exact bytes are needed to verify a content address).
   * Non-2xx, timeout or network failure → null (fail closed, like the other read methods).
   */
  private async fetchDeliveryText(endpoint: string): Promise<{ text: string; etag: string | null } | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const headers: Record<string, string> = {
      [HEADER_REQUEST_ID]: `next-content-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
    Object.assign(headers, correlationHeadersFor({ lineage: await currentRequestLineage() }));
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, { headers, signal: controller.signal });
      if (response.status !== 200) return null;
      return { text: await response.text(), etag: response.headers.get("etag") };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  /** Parses delivery JSON and refuses anything carrying a learner answer key (defence in depth, Risk 3). */
  private static parseLearnerSafe<T>(text: string): T | null {
    try {
      const value = JSON.parse(text) as unknown;
      return findForbiddenLearnerKeys(value).length === 0 ? (value as T) : null;
    } catch {
      return null;
    }
  }

  /** W6-F — the public manifest projection of the served generation, or null. */
  public async getManifest(): Promise<ContentDeliveryManifest | null> {
    const got = await this.fetchDeliveryText("/v1/content/manifest");
    if (!got) return null;
    const manifest = ContentServiceClient.parseLearnerSafe<ContentDeliveryManifest>(got.text);
    if (!manifest || typeof manifest.generationId !== "string" || !Array.isArray(manifest.entries)) return null;
    // only public entries are ever served; anything else is refused, never passed on
    if (manifest.entries.some((e) => e?.visibility !== "public" || e?.status !== "READY")) return null;
    return manifest;
  }

  /**
   * W6-F — one public artifact by its content address, or null. The body is verified: sha256 of the received bytes must
   * equal `artifactKey` (a mismatched or tampered body is refused).
   */
  public async getArtifact<T = unknown>(artifactKey: string): Promise<T | null> {
    if (!SHA256_HEX_RE.test(artifactKey)) return null;
    const got = await this.fetchDeliveryText(`/v1/content/artifacts/${artifactKey}`);
    if (!got || sha256HexOfText(got.text) !== artifactKey) return null;
    return ContentServiceClient.parseLearnerSafe<T>(got.text);
  }

  /**
   * W6-F — the delivered KE content-version artifact served for `contentVersionId` in the current generation, or null.
   * Verified: the body hashes to the key in its `ETag` (`"sha256-<artifactKey>"`) and names the requested version.
   */
  public async getContentVersionArtifact(contentVersionId: string): Promise<KeContentVersionDeliveryArtifact | null> {
    const got = await this.fetchDeliveryText(`/v1/content/content-versions/${encodeURIComponent(contentVersionId)}`);
    if (!got) return null;
    const etagKey = /^"sha256-([0-9a-f]{64})"$/.exec(got.etag ?? "")?.[1];
    if (!etagKey || sha256HexOfText(got.text) !== etagKey) return null;
    const artifact = ContentServiceClient.parseLearnerSafe<KeContentVersionDeliveryArtifact>(got.text);
    if (!artifact || artifact.contentVersionId !== contentVersionId) return null;
    return artifact;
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
