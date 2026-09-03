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
  type SocialNotificationDto,
  type CreateSocialPostRequest,
  type CreateSocialCommentRequest,
  type UpdateSocialProfileRequest,
  type ReportSocialContentRequest,
} from "@kpss/contracts";
import { correlationHeadersFor, type RequestCorrelationInput } from "@/lib/observability/request-lineage";
import { currentRequestLineage } from "@/lib/observability/next-lineage";

export interface SocialClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
}

export class SocialServiceClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options?: SocialClientOptions) {
    this.baseUrl = options?.baseUrl ?? process.env.SOCIAL_API_BASE_URL ?? "http://localhost:3003";
    this.timeoutMs = options?.timeoutMs ?? 5_000;
  }

  public async getMeta(correlation?: RequestCorrelationInput): Promise<SocialMetaDto | null> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);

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

  public async checkLive(correlation?: RequestCorrelationInput): Promise<SocialHealthResponse | null> {
    try {
      const headers: Record<string, string> = {};
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);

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

  public async checkReady(correlation?: RequestCorrelationInput): Promise<SocialHealthResponse | null> {
    try {
      const headers: Record<string, string> = {};
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);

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

  // ----------------------------------------------------
  // FEEDS
  // ----------------------------------------------------

  public async getTimelineFeed(
    token: string,
    options?: { cursor?: string; limit?: number },
    correlation?: RequestCorrelationInput
  ): Promise<SocialFeedPageDto | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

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

  public async getDiscoveryFeed(
    token?: string,
    options?: { cursor?: string; limit?: number },
    correlation?: RequestCorrelationInput
  ): Promise<SocialFeedPageDto | null> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token.trim()}`;
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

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

  public async getUserPosts(
    token: string | undefined,
    authorId: string,
    options?: { cursor?: string; limit?: number },
    correlation?: RequestCorrelationInput
  ): Promise<SocialFeedPageDto | null> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token.trim()}`;
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const query = new URLSearchParams();
      if (options?.cursor) query.set("cursor", options.cursor);
      if (options?.limit) query.set("limit", String(options.limit));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/feed/users/${authorId}?${query.toString()}`, {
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

  // ----------------------------------------------------
  // PROFILES
  // ----------------------------------------------------

  public async getProfile(
    token: string | undefined,
    userId: string,
    correlation?: RequestCorrelationInput
  ): Promise<SocialProfileDto | null> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token.trim()}`;
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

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

  public async getProfileByUsername(
    token: string | undefined,
    username: string,
    correlation?: RequestCorrelationInput
  ): Promise<SocialProfileDto | null> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token.trim()}`;
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/profiles/username/${username}`, {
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

  public async updateProfile(
    token: string,
    request: UpdateSocialProfileRequest,
    correlation?: RequestCorrelationInput
  ): Promise<SocialProfileDto | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/profiles/me`, {
        method: "PUT",
        headers,
        body: JSON.stringify(request),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as SocialProfileDto;
    } catch {
      return null;
    }
  }

  // ----------------------------------------------------
  // POSTS
  // ----------------------------------------------------

  public async getPost(
    token: string | undefined,
    postId: string,
    correlation?: RequestCorrelationInput
  ): Promise<SocialPostDto | null> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token.trim()}`;
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/posts/${postId}`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as SocialPostDto;
    } catch {
      return null;
    }
  }

  public async createPost(
    token: string,
    request: CreateSocialPostRequest,
    correlation?: RequestCorrelationInput
  ): Promise<SocialPostDto | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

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

  public async deletePost(
    token: string,
    postId: string,
    correlation?: RequestCorrelationInput
  ): Promise<boolean> {
    if (!token) return false;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/posts/${postId}`, {
        method: "DELETE",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      return res.ok;
    } catch {
      return false;
    }
  }

  // ----------------------------------------------------
  // COMMENTS
  // ----------------------------------------------------

  public async getComments(
    token: string | undefined,
    postId: string,
    options?: { cursor?: string; limit?: number },
    correlation?: RequestCorrelationInput
  ): Promise<{ items: SocialCommentDto[]; nextCursor?: string } | null> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token.trim()}`;
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const query = new URLSearchParams();
      if (options?.cursor) query.set("cursor", options.cursor);
      if (options?.limit) query.set("limit", String(options.limit));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/posts/${postId}/comments?${query.toString()}`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as { items: SocialCommentDto[]; nextCursor?: string };
    } catch {
      return null;
    }
  }

  public async createComment(
    token: string,
    postId: string,
    request: CreateSocialCommentRequest,
    correlation?: RequestCorrelationInput
  ): Promise<SocialCommentDto | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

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

  public async deleteComment(
    token: string,
    commentId: string,
    correlation?: RequestCorrelationInput
  ): Promise<boolean> {
    if (!token) return false;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/comments/${commentId}`, {
        method: "DELETE",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      return res.ok;
    } catch {
      return false;
    }
  }

  // ----------------------------------------------------
  // REACTIONS & BOOKMARKS
  // ----------------------------------------------------

  public async likePost(token: string, postId: string, correlation?: RequestCorrelationInput): Promise<boolean> {
    if (!token) return false;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/posts/${postId}/reactions`, {
        method: "POST",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      return res.ok;
    } catch {
      return false;
    }
  }

  public async unlikePost(token: string, postId: string, correlation?: RequestCorrelationInput): Promise<boolean> {
    if (!token) return false;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/posts/${postId}/reactions`, {
        method: "DELETE",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      return res.ok;
    } catch {
      return false;
    }
  }

  public async bookmarkPost(token: string, postId: string, correlation?: RequestCorrelationInput): Promise<boolean> {
    if (!token) return false;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/posts/${postId}/bookmarks`, {
        method: "POST",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      return res.ok;
    } catch {
      return false;
    }
  }

  public async unbookmarkPost(token: string, postId: string, correlation?: RequestCorrelationInput): Promise<boolean> {
    if (!token) return false;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/posts/${postId}/bookmarks`, {
        method: "DELETE",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      return res.ok;
    } catch {
      return false;
    }
  }

  // ----------------------------------------------------
  // RELATIONSHIPS
  // ----------------------------------------------------

  public async followUser(token: string, targetUserId: string, correlation?: RequestCorrelationInput): Promise<boolean> {
    if (!token) return false;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/follows/${targetUserId}`, {
        method: "POST",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      return res.ok;
    } catch {
      return false;
    }
  }

  public async unfollowUser(token: string, targetUserId: string, correlation?: RequestCorrelationInput): Promise<boolean> {
    if (!token) return false;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/follows/${targetUserId}`, {
        method: "DELETE",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      return res.ok;
    } catch {
      return false;
    }
  }

  public async blockUser(token: string, targetUserId: string, correlation?: RequestCorrelationInput): Promise<boolean> {
    if (!token) return false;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/blocks/${targetUserId}`, {
        method: "POST",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      return res.ok;
    } catch {
      return false;
    }
  }

  public async unblockUser(token: string, targetUserId: string, correlation?: RequestCorrelationInput): Promise<boolean> {
    if (!token) return false;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/blocks/${targetUserId}`, {
        method: "DELETE",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      return res.ok;
    } catch {
      return false;
    }
  }

  // ----------------------------------------------------
  // NOTIFICATIONS
  // ----------------------------------------------------

  public async getNotifications(
    token: string,
    limit?: number,
    correlation?: RequestCorrelationInput
  ): Promise<{ items: SocialNotificationDto[]; unreadCount: number } | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const query = new URLSearchParams();
      if (limit) query.set("limit", String(limit));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/notifications?${query.toString()}`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as { items: SocialNotificationDto[]; unreadCount: number };
    } catch {
      return null;
    }
  }

  public async markNotificationRead(
    token: string,
    notificationId: string,
    correlation?: RequestCorrelationInput
  ): Promise<boolean> {
    if (!token) return false;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/notifications/${notificationId}/read`, {
        method: "POST",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      return res.ok;
    } catch {
      return false;
    }
  }

  // ----------------------------------------------------
  // REPORTS
  // ----------------------------------------------------

  public async reportContent(
    token: string,
    request: ReportSocialContentRequest,
    correlation?: RequestCorrelationInput
  ): Promise<{ success: boolean; reportId?: string }> {
    if (!token) return { success: false };

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/reports`, {
        method: "POST",
        headers,
        body: JSON.stringify(request),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return { success: false };
      return (await res.json()) as { success: boolean; reportId?: string };
    } catch {
      return { success: false };
    }
  }

  // ----------------------------------------------------
  // RESILIENCE HELPER
  // ----------------------------------------------------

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
