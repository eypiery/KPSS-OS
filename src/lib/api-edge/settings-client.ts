import "server-only";

/**
 * @fileoverview Typed edge/gateway client for Standalone Settings API.
 *
 * SETTINGS-CUTOVER-A — this is the ONLY normal Next → Settings transport.
 * Server-side only; the browser never learns the physical Settings API URL.
 *
 * Supports:
 *   - User-facing routes (JWT forwarding): getSettings, updateSettings,
 *     createDefaultSettings, exportSettings, importSettings
 *   - Internal system routes (x-service-auth): systemGetRefreshCandidates,
 *     systemMarkRefreshAttempt, systemMarkRefreshSuccess, systemGetRefreshMarkers
 */

import {
  HEADER_REQUEST_ID,
  type CreateDefaultSettingsRequest,
  type SettingsBackupDto,
  type SettingsImportRequest,
  type SettingsMetaDto,
  type SettingsRefreshCandidatesRequest,
  type SettingsRefreshCandidatesResponse,
  type SettingsRefreshMarkersDto,
  type UpdateSettingsRequest,
  type UserSettingsDto,
} from "@kpss/contracts";
import { correlationHeadersFor } from "@/lib/observability/request-lineage";
import { currentRequestLineage } from "@/lib/observability/next-lineage";
import { createCoreServiceAuthHeaders } from "./service-credentials";

export class SettingsServiceUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SettingsServiceUnavailableError";
  }
}

export interface SettingsServiceClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  /** Server-only Core -> Settings pair credential for internal system routes. */
  serviceSecret?: string;
}

interface CallOptions {
  method?: "GET" | "POST" | "PUT";
  body?: unknown;
  /** User JWT — forwarded as Bearer. */
  authToken?: string;
  /** Use the Core -> Settings pair credential (system flows only). */
  system?: boolean;
}

export class SettingsServiceClient {
  private readonly explicitBaseUrl?: string;
  private readonly explicitServiceSecret?: string;
  private readonly timeoutMs: number;

  constructor(options?: SettingsServiceClientOptions) {
    this.explicitBaseUrl = options?.baseUrl;
    this.explicitServiceSecret = options?.serviceSecret;
    this.timeoutMs = options?.timeoutMs ?? 5000;
  }

  /**
   * Resolved per call: a constructor override wins, otherwise the current env.
   * Reading env lazily keeps the module-level singleton usable in tests that
   * only learn the service URL after an in-process server binds a port.
   */
  private get baseUrl(): string {
    return (
      this.explicitBaseUrl ??
      process.env.SETTINGS_API_BASE_URL ??
      "http://127.0.0.1:3008"
    ).replace(/\/$/, "");
  }

  private get serviceSecret(): string | undefined {
    return this.explicitServiceSecret ?? process.env.SETTINGS_SERVICE_SECRET;
  }

  private async call<T>(path: string, opts: CallOptions = {}): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [HEADER_REQUEST_ID]: `next-settings-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
    // W0-C2 — correlation/causation/W3C trace headers for this BFF hop.
    Object.assign(headers, correlationHeadersFor({ lineage: await currentRequestLineage() }));
    if (opts.system) {
      if (!this.serviceSecret) {
        throw new Error("SettingsServiceClient: system call requires SETTINGS_SERVICE_SECRET.");
      }
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
    } else if (opts.authToken) {
      headers.Authorization = `Bearer ${opts.authToken}`;
    }

    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method: opts.method ?? "GET",
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: controller.signal,
        cache: "no-store",
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        if (res.status >= 500 || res.status === 502 || res.status === 503 || res.status === 504) {
          throw new SettingsServiceUnavailableError(`Settings API ${res.status} for ${path}: ${text}`);
        }
        if (res.status === 404) {
          throw new SettingsNotFoundError(`Settings API 404 for ${path}: ${text}`);
        }
        throw new Error(`Settings API ${res.status} for ${path}: ${text}`);
      }

      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof SettingsServiceUnavailableError) throw err;
      if (err instanceof SettingsNotFoundError) throw err;
      if (err instanceof Error && (err.name === "AbortError" || err.name === "TypeError")) {
        throw new SettingsServiceUnavailableError(`Settings API unreachable for ${path}: ${err.message}`);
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
      return await this.call<SettingsMetaDto>("/meta");
    } catch {
      return null;
    }
  }

  // ==========================================
  // USER SETTINGS (JWT-bound)
  // ==========================================

  public async getSettings(authToken: string): Promise<UserSettingsDto | null> {
    try {
      return await this.call<UserSettingsDto>("/v1/settings", { authToken });
    } catch (err) {
      if (err instanceof SettingsNotFoundError) return null;
      if (err instanceof SettingsServiceUnavailableError) return null;
      return null;
    }
  }

  public async updateSettings(
    authToken: string,
    input: UpdateSettingsRequest,
  ): Promise<UserSettingsDto | null> {
    try {
      return await this.call<UserSettingsDto>("/v1/settings", {
        method: "PUT",
        body: input,
        authToken,
      });
    } catch {
      return null;
    }
  }

  public async createDefaultSettings(
    authToken: string,
    input?: CreateDefaultSettingsRequest,
  ): Promise<UserSettingsDto | null> {
    try {
      return await this.call<UserSettingsDto>("/v1/settings/default", {
        method: "POST",
        body: input ?? {},
        authToken,
      });
    } catch {
      return null;
    }
  }

  // ==========================================
  // EXPORT / IMPORT (JWT-bound)
  // ==========================================

  public async exportSettings(authToken: string): Promise<SettingsBackupDto | null> {
    try {
      return await this.call<SettingsBackupDto>("/v1/settings/export", { authToken });
    } catch (err) {
      if (err instanceof SettingsNotFoundError) return null;
      if (err instanceof SettingsServiceUnavailableError) return null;
      return null;
    }
  }

  public async importSettings(
    authToken: string,
    input: SettingsImportRequest,
  ): Promise<SettingsBackupDto | null> {
    try {
      return await this.call<SettingsBackupDto>("/v1/settings/import", {
        method: "PUT",
        body: input,
        authToken,
      });
    } catch {
      return null;
    }
  }

  // ==========================================
  // INTERNAL / SYSTEM (x-service-auth)
  // ==========================================

  public async systemGetRefreshCandidates(
    input: SettingsRefreshCandidatesRequest,
  ): Promise<SettingsRefreshCandidatesResponse> {
    return this.call<SettingsRefreshCandidatesResponse>(
      "/v1/internal/settings/refresh-candidates",
      { method: "POST", body: input, system: true },
    );
  }

  public async systemMarkRefreshAttempt(userId: string): Promise<void> {
    await this.call<{ ok: true }>(
      "/v1/internal/settings/refresh-attempt",
      { method: "POST", body: { userId }, system: true },
    );
  }

  public async systemMarkRefreshSuccess(userId: string, date: string): Promise<void> {
    await this.call<{ ok: true }>(
      "/v1/internal/settings/refresh-success",
      { method: "POST", body: { userId, date }, system: true },
    );
  }

  public async systemGetRefreshMarkers(userId: string): Promise<SettingsRefreshMarkersDto> {
    return this.call<SettingsRefreshMarkersDto>(
      `/v1/internal/settings/refresh-markers?userId=${encodeURIComponent(userId)}`,
      { system: true },
    );
  }

  public async systemGetSettings(userId: string): Promise<UserSettingsDto | null> {
    try {
      return await this.call<UserSettingsDto>(
        `/v1/internal/settings/user?userId=${encodeURIComponent(userId)}`,
        { system: true },
      );
    } catch (err) {
      if (err instanceof SettingsNotFoundError) return null;
      return null;
    }
  }
}

export class SettingsNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SettingsNotFoundError";
  }
}

export const settingsServiceClient = new SettingsServiceClient();
