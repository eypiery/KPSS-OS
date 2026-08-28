/**
 * @fileoverview Temporary Core Practice Exams Adapter.
 * Encapsulates the transitional repository persistence seam prior to physical database isolation in EXAMS-DB-A.
 *
 * Boundary Rule:
 * Only this adapter may interface with transitional storage.
 * Domain logic, routes, and clients depend strictly on IExamsRepository.
 */

import type {
  CreateExamRequest,
  ExamDto,
  ExamListResponse,
  ExamsAiContextDto,
  ExamsBackupDto,
  ExamsImportRequest,
  ExamsImportResponse,
  ExamsTrendInputsResponse,
  UpdateExamRequest,
} from "@kpss/contracts";
import type { IExamsRepository } from "../domain/types.js";
import { InMemoryExamsRepository } from "./in-memory-exams-adapter.js";

export class TemporaryCoreExamsAdapter implements IExamsRepository {
  private inMemoryFallback: InMemoryExamsRepository;

  constructor() {
    this.inMemoryFallback = new InMemoryExamsRepository();
  }

  async createExam(userId: string, data: CreateExamRequest): Promise<{ id: string }> {
    return this.inMemoryFallback.createExam(userId, data);
  }

  async getExamById(userId: string, id: string): Promise<ExamDto | null> {
    return this.inMemoryFallback.getExamById(userId, id);
  }

  async listExams(
    userId: string,
    options?: { limit?: number; offset?: number },
  ): Promise<ExamListResponse> {
    return this.inMemoryFallback.listExams(userId, options);
  }

  async updateExam(userId: string, id: string, data: UpdateExamRequest): Promise<boolean> {
    return this.inMemoryFallback.updateExam(userId, id, data);
  }

  async deleteExam(userId: string, id: string): Promise<boolean> {
    return this.inMemoryFallback.deleteExam(userId, id);
  }

  async exportBackup(userId: string): Promise<ExamsBackupDto> {
    return this.inMemoryFallback.exportBackup(userId);
  }

  async importBackup(userId: string, data: ExamsImportRequest): Promise<ExamsImportResponse> {
    return this.inMemoryFallback.importBackup(userId, data);
  }

  async getCronTrendInputs(userId: string): Promise<ExamsTrendInputsResponse> {
    return this.inMemoryFallback.getCronTrendInputs(userId);
  }

  async getAiContext(userId: string, limit: number): Promise<ExamsAiContextDto> {
    return this.inMemoryFallback.getAiContext(userId, limit);
  }
}

export function createTemporaryCoreExamsAdapter(): TemporaryCoreExamsAdapter {
  return new TemporaryCoreExamsAdapter();
}
