/**
 * @fileoverview In-memory scheduler-state store (W11-P, WAVE11 D-W11-1) for
 * hermetic tests. Mirrors `PostgresRefreshScheduleRepository`: a schedule
 * exists only for a provisioned user (decided by the injected predicate), a
 * write for an unprovisioned user is a no-op, and candidate ordering is
 * attempt ASC NULLS FIRST, user id ASC.
 */

import type { SettingsRefreshCandidatesRequest } from "@kpss/contracts";
import type { ISettingsRefreshScheduleRepository, SettingsRefreshMarkers } from "../domain/types.js";

export interface ProvisionedUsersView {
  /** True when the user has a settings row. */
  has(userId: string): boolean;
  /** All provisioned user ids (insertion order). */
  list(): string[];
}

const EMPTY: SettingsRefreshMarkers = { lastRefreshDate: null, lastRefreshAttemptAt: null };

export class InMemoryRefreshScheduleRepository implements ISettingsRefreshScheduleRepository {
  private readonly schedules = new Map<string, SettingsRefreshMarkers>();

  constructor(private readonly provisioned: ProvisionedUsersView) {}

  private marker(userId: string): SettingsRefreshMarkers {
    return this.schedules.get(userId) ?? EMPTY;
  }

  async getRefreshMarkers(userId: string): Promise<SettingsRefreshMarkers | null> {
    if (!this.provisioned.has(userId)) return null;
    return { ...this.marker(userId) };
  }

  async markRefreshAttempt(userId: string): Promise<void> {
    if (!this.provisioned.has(userId)) return;
    this.schedules.set(userId, { ...this.marker(userId), lastRefreshAttemptAt: new Date().toISOString() });
  }

  async markRefreshSuccess(userId: string, date: string): Promise<void> {
    if (!this.provisioned.has(userId)) return;
    this.schedules.set(userId, { ...this.marker(userId), lastRefreshDate: date });
  }

  /** Backup restore: replace both markers (nulls included). */
  restoreMarkers(userId: string, markers: SettingsRefreshMarkers): void {
    this.schedules.set(userId, {
      lastRefreshDate: markers.lastRefreshDate ?? null,
      lastRefreshAttemptAt: markers.lastRefreshAttemptAt ?? null,
    });
  }

  /** A settings row was just provisioned: drop any orphaned schedule. */
  discardOrphanedSchedule(userId: string): void {
    this.schedules.delete(userId);
  }

  async getRefreshCandidates(input: SettingsRefreshCandidatesRequest): Promise<string[]> {
    const { today, priorityUserIds, priorityLimit, totalLimit } = input;
    const pool = new Set(priorityUserIds);
    const users = this.provisioned.list();

    const cmp = (a: string, b: string): number => {
      const aa = this.marker(a).lastRefreshAttemptAt;
      const bb = this.marker(b).lastRefreshAttemptAt;
      if (aa === null && bb !== null) return -1;
      if (aa !== null && bb === null) return 1;
      if (aa !== null && bb !== null && aa !== bb) return aa < bb ? -1 : 1;
      return a < b ? -1 : a > b ? 1 : 0;
    };

    const prioritySelected = users
      .filter((u) => pool.has(u))
      .sort(cmp)
      .slice(0, Math.min(priorityLimit, totalLimit));
    const selected = new Set(prioritySelected);

    const remaining = users
      .filter((u) => !selected.has(u))
      .filter((u) => {
        const m = this.marker(u);
        return pool.has(u) || m.lastRefreshDate === null || m.lastRefreshDate < today;
      })
      .sort(cmp)
      .slice(0, Math.max(totalLimit - prioritySelected.length, 0));

    return [...prioritySelected, ...remaining];
  }

  clearUser(userId: string): void {
    this.schedules.delete(userId);
  }

  clear(): void {
    this.schedules.clear();
  }
}
