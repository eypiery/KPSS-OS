/**
 * @fileoverview W10-A1 — settings-api user-settings owner Query client (D-W10-3: the exam date stays on this owner Query).
 *
 * Mirrors Core `settingsServiceClient.systemGetSettings(userId)` (`src/lib/api-edge/settings-client.ts`): one GET, a 5 s
 * deadline, and ANY failure (incl. 404 "no settings yet") answers `null`.
 */

import type { UserSettingsDto } from "@kpss/contracts";
import type { OwnerHttpClient } from "./owner-http.js";

export const SETTINGS_USER_PATH = "/v1/internal/settings/user" as const;
/** Core's settings client deadline. */
export const SETTINGS_USER_TIMEOUT_MS = 5_000;

export interface SettingsUserClient {
  getSettings(userId: string): Promise<UserSettingsDto | null>;
}

export function createSettingsUserClient(http: OwnerHttpClient): SettingsUserClient {
  return {
    async getSettings(userId) {
      const result = await http.get({ path: SETTINGS_USER_PATH, query: { userId } });
      if (result.kind !== "response" || result.status < 200 || result.status >= 300) return null;
      if (result.body.state !== "json" || typeof result.body.value !== "object" || result.body.value === null) {
        return null;
      }
      return result.body.value as UserSettingsDto;
    },
  };
}
