/**
 * @fileoverview Practice Exams REST routes (/v1/exams).
 */

import {
  createBadRequestError,
  createCausalWriteRecorder,
  createNotFoundError,
  withCausalWrite,
  type WithCausalWrite,
  type ExamDto,
  type ExamListResponse,
  type ExamsBackupDto,
  type ExamsImportResponse,
} from "@kpss/contracts";
import {
  HttpServer,
  RequestContext,
  requireAuthenticatedUser,
} from "@kpss/service-core";
import type { IExamsRepository } from "../domain/types.js";
import {
  createExamSchema,
  examListFiltersSchema,
  examsImportSchema,
  updateExamSchema,
} from "../domain/validation.js";
import { mutationOptionsFromRequest } from "./exams-event-context.js";

export function registerExamsRoutes(server: HttpServer, repository: IExamsRepository): void {
  // 1. List user exams
  server.get("/v1/exams", async (ctx: RequestContext): Promise<ExamListResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const parsedFilters = examListFiltersSchema.safeParse(ctx.query ?? {});
    const options = parsedFilters.success ? parsedFilters.data : {};

    return repository.listExams(userId, options);
  });

  // 1a. Full user-owned backup slice (ids preserved). EXAMS-RESIDUAL-SERVICE-SEAM-A.
  server.get("/v1/exams/export", async (ctx: RequestContext): Promise<ExamsBackupDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    return repository.exportBackup(userId);
  });

  // 1b. Restore the user-owned Exams slice inside one Exams-DB transaction.
  server.put("/v1/exams/import", async (ctx: RequestContext): Promise<ExamsImportResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const parsed = examsImportSchema.safeParse(ctx.body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => i.message).join(", ");
      throw createBadRequestError(`Geçersiz yedek verisi: ${issues}`);
    }
    return repository.importBackup(userId, parsed.data, mutationOptionsFromRequest(ctx));
  });

  // 2. Get single exam by ID (with subject and topic results)
  server.get("/v1/exams/:id", async (ctx: RequestContext): Promise<ExamDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;
    if (!id) {
      throw createBadRequestError("Geçersiz deneme kimliği.");
    }

    const exam = await repository.getExamById(userId, id);
    if (!exam) {
      throw createNotFoundError("Deneme bulunamadı.");
    }

    return exam;
  });

  // 3. Create a new practice exam
  // W4-R: commands 3–5 additively report `causal` (the last `assessment.exam.changed` event the write committed).
  server.post("/v1/exams", async (ctx: RequestContext): Promise<WithCausalWrite<{ id: string }>> => {
    const { userId } = requireAuthenticatedUser(ctx);

    const parseResult = createExamSchema.safeParse(ctx.body);
    if (!parseResult.success) {
      const issues = parseResult.error.issues.map((i) => i.message).join(", ");
      throw createBadRequestError(`Geçersiz deneme verisi: ${issues}`);
    }

    const causal = createCausalWriteRecorder();
    const created = await repository.createExam(userId, parseResult.data, mutationOptionsFromRequest(ctx, causal));
    return withCausalWrite(created, causal);
  });

  // 4. Update an existing practice exam
  server.put("/v1/exams/:id", async (ctx: RequestContext): Promise<WithCausalWrite<{ success: boolean }>> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;
    if (!id) {
      throw createBadRequestError("Geçersiz deneme kimliği.");
    }

    const parseResult = updateExamSchema.safeParse(ctx.body);
    if (!parseResult.success) {
      const issues = parseResult.error.issues.map((i) => i.message).join(", ");
      throw createBadRequestError(`Geçersiz deneme verisi: ${issues}`);
    }

    const causal = createCausalWriteRecorder();
    const success = await repository.updateExam(userId, id, parseResult.data, mutationOptionsFromRequest(ctx, causal));
    if (!success) {
      throw createNotFoundError("Deneme bulunamadı veya güncelleme yetkiniz yok.");
    }

    return withCausalWrite({ success: true }, causal);
  });

  // 5. Delete a practice exam
  server.delete("/v1/exams/:id", async (ctx: RequestContext): Promise<WithCausalWrite<{ success: boolean }>> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;
    if (!id) {
      throw createBadRequestError("Geçersiz deneme kimliği.");
    }

    const causal = createCausalWriteRecorder();
    const success = await repository.deleteExam(userId, id, mutationOptionsFromRequest(ctx, causal));
    if (!success) {
      throw createNotFoundError("Deneme bulunamadı veya silme yetkiniz yok.");
    }

    return withCausalWrite({ success: true }, causal);
  });
}
