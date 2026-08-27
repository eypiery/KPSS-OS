/**
 * @fileoverview Typed edge/gateway client for Standalone Settings API.
 * Follows distributed service contract patterns with timeout, trace correlation,
 * and Authorization forwarding.
 *
 * Browser must never know the physical Settings API URL.
 * This client runs server-side only (Edge/Node).
 */

import {
  HEADER_REQUEST_ID,
  type CreateDefaultSettingsRequest,
  type SettingsMetaDto,
  type UpdateSettingsRequest,
  type UserSettingsDto,
} from "@kpss/contracts";

export interface SettingsServiceClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
}

export class SettingsServiceClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options?: SettingsServiceClientOptions) {
    this.baseUrl =
      options?.baseUrl ||
      process.env.SETTINGS_API_BASE_URL ||
      process.env.NEXT_PUBLIC_SETTINGS_API_URL ||
      "http://127.0.0.1:3008";
    this.timeoutMs = options?.timeoutMs || 5000;
  }

  private async fetchWithTimeout<T>(
    path: string,
    init: RequestInit = {},
    authToken?: string,
  ): Promise<T | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [HEADER_REQUEST_ID]: `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      ...((init.headers as Record<string, string>) || {}),
    };

    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        signal: controller.signal,
      });

      if (res.status === 404) {
        return null;
      }

      if (!res.ok) {
        throw new Error(`Settings API request failed [${res.status}]: ${await res.text()}`);
      }

      return (await res.json()) as T;
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`Settings API request timed out after ${this.timeoutMs}ms: ${path}`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // ==========================================
  // HEALTH & META
  // ==========================================

  public async getMeta(): Promise<SettingsMetaDto | null> {
    try {
      return await this.fetchWithTimeout<SettingsMetaDto>("/meta");
    } catch {
      return null;
    }
  }

  // ==========================================
  // USER SETTINGS
  // ==========================================

  public async getSettings(authToken: string): Promise<UserSettingsDto | null> {
    try {
      return await this.fetchWithTimeout<UserSettingsDto>("/v1/settings", {}, authToken);
    } catch {
      return null;
    }
  }

  public async updateSettings(
    authToken: string,
    input: UpdateSettingsRequest,
  ): Promise<UserSettingsDto | null> {
    try {
      return await this.fetchWithTimeout<UserSettingsDto>(
        "/v1/settings",
        { method: "PUT", body: JSON.stringify(input) },
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async createDefaultSettings(
    authToken: string,
    input?: CreateDefaultSettingsRequest,
  ): Promise<UserSettingsDto | null> {
    try {
      return await this.fetchWithTimeout<UserSettingsDto>(
        "/v1/settings/default",
        { method: "POST", body: JSON.stringify(input ?? {}) },
        authToken,
      );
    } catch {
      return null;
    }
  }
}

export const settingsServiceClient = new SettingsServiceClient();
