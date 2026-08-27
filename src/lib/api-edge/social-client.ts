/**
 * @fileoverview API Edge / Gateway Client adapter for Social API service.
 * Resilient proxy seam with bounded timeouts, request correlation, and failure isolation.
 */

import {
  type SocialProfileDto,
  type SocialPostDto,
  type SocialCommentDto,
  type SocialFeedPageDto,
  type SocialHealthResponse,
  type SocialMetaDto,
  type CreateSocialPostRequest,
  type CreateSocialCommentRequest,
  HEADER_REQUEST_ID,
} from "@kpss/contracts";

export interface SocialClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
}

export class SocialServiceClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options?: SocialClientOptions) {
    this.baseUrl = options?.baseUrl ?? process.env.SOCIAL_API_BASE_URL ?? "http://localhost:3003";
    this.timeoutMs = options?.timeoutMs ?? 10_000;
  }

  /**
   * Fetches Social API metadata with failure isolation.
   */
  public async getMeta(requestId?: string): Promise<SocialMetaDto | null> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);

      const res = await fetch(`${this.baseUrl}/v1/meta`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as SocialMetaDto;
    } catch {
      return null;
    }
  }

  /**
   * Checks liveness of Social API service.
   */
  public async checkLive(requestId?: string): Promise<SocialHealthResponse | null> {
    try {
      const headers: Record<string, string> = {};
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);

      const res = await fetch(`${this.baseUrl}/health/live`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as SocialHealthResponse;
    } catch {
      return null;
    }
  }

  /**
   * Checks readiness of Social API service.
   */
  public async checkReady(requestId?: string): Promise<SocialHealthResponse | null> {
    try {
      const headers: Record<string, string> = {};
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);

      const res = await fetch(`${this.baseUrl}/health/ready`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as SocialHealthResponse;
    } catch {
      return null;
    }
  }

  /**
   * Fetches personalized timeline feed.
   */
  public async getTimelineFeed(
    token: string,
    options?: { cursor?: string; limit?: number },
    requestId?: string
  ): Promise<SocialFeedPageDto | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

      const query = new URLSearchParams();
      if (options?.cursor) query.set("cursor", options.cursor);
      if (options?.limit) query.set("limit", String(options.limit));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/feed?${query.toString()}`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as SocialFeedPageDto;
    } catch {
      return null;
    }
  }

  /**
   * Fetches public discovery feed.
   */
  public async getDiscoveryFeed(
    token?: string,
    options?: { cursor?: string; limit?: number },
    requestId?: string
  ): Promise<SocialFeedPageDto | null> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token.trim()}`;
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

      const query = new URLSearchParams();
      if (options?.cursor) query.set("cursor", options.cursor);
      if (options?.limit) query.set("limit", String(options.limit));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/feed/discovery?${query.toString()}`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as SocialFeedPageDto;
    } catch {
      return null;
    }
  }

  /**
   * Fetches profile by user ID.
   */
  public async getProfile(
    token: string | undefined,
    userId: string,
    requestId?: string
  ): Promise<SocialProfileDto | null> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token.trim()}`;
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/profiles/${userId}`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as SocialProfileDto;
    } catch {
      return null;
    }
  }

  /**
   * Creates a post with verified user authorization.
   */
  public async createPost(
    token: string,
    request: CreateSocialPostRequest,
    requestId?: string
  ): Promise<SocialPostDto | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/posts`, {
        method: "POST",
        headers,
        body: JSON.stringify(request),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as SocialPostDto;
    } catch {
      return null;
    }
  }

  /**
   * Creates a comment on a post with verified user authorization.
   */
  public async createComment(
    token: string,
    postId: string,
    request: CreateSocialCommentRequest,
    requestId?: string
  ): Promise<SocialCommentDto | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/posts/${postId}/comments`, {
        method: "POST",
        headers,
        body: JSON.stringify(request),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as SocialCommentDto;
    } catch {
      return null;
    }
  }

  /**
   * Safe execution wrapper: if Social service is down, falls back safely
   * without cascading error into Core study workflows.
   */
  public async executeSafe<T>(
    operation: () => Promise<T>,
    fallbackValue: T
  ): Promise<T> {
    try {
      return await operation();
    } catch {
      return fallbackValue;
    }
  }
}

export const socialServiceClient = new SocialServiceClient();
