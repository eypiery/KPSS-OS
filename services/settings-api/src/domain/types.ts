/**
 * @fileoverview Domain Ports and Repository Interfaces for Settings Service.
 * Isolates persistence and external dependencies from domain logic.
 */

import type {
  CreateDefaultSettingsRequest,
  UpdateSettingsRequest,
  UserSettingsDto,
} from "@kpss/contracts";

export interface SubjectWeight {
  id: string;
  name: string;
  examQuestionCount: number;
}

export interface ISettingsContentProvider {
  getSubjectWeights(): Promise<SubjectWeight[]>;
}

export interface ISettingsRepository {
  getSettings(userId: string): Promise<UserSettingsDto | null>;
  updateSettings(userId: string, input: UpdateSettingsRequest): Promise<UserSettingsDto>;
  createDefaultSettings(userId: string, input?: CreateDefaultSettingsRequest): Promise<UserSettingsDto>;
}
