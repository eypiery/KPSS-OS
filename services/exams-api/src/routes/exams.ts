/**
 * @fileoverview Practice Exams REST routes (/v1/exams).
 */

import {
  createBadRequestError,
  createNotFoundError,
  type ExamDto,
  type ExamListResponse,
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
  updateExamSchema,
} from "../domain/validation.js";

export function registerExamsRoutes(server: HttpServer, repository: IExamsRepository): void {
  // 1. List user exams
  server.get("/v1/exams", async (ctx: RequestContext): Promise<ExamListResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const parsedFilters = examListFiltersSchema.safeParse(ctx.query ?? {});
    const options = parsedFilters.success ? parsedFilters.data : {};

    return repository.listExams(userId, options);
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
  server.post("/v1/exams", async (ctx: RequestContext): Promise<{ id: string }> => {
    const { userId } = requireAuthenticatedUser(ctx);

    const parseResult = createExamSchema.safeParse(ctx.body);
    if (!parseResult.success) {
      const issues = parseResult.error.issues.map((i) => i.message).join(", ");
      throw createBadRequestError(`Geçersiz deneme verisi: ${issues}`);
    }

    return repository.createExam(userId, parseResult.data);
  });

  // 4. Update an existing practice exam
  server.put("/v1/exams/:id", async (ctx: RequestContext): Promise<{ success: boolean }> => {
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

    const success = await repository.updateExam(userId, id, parseResult.data);
    if (!success) {
      throw createNotFoundError("Deneme bulunamadı veya güncelleme yetkiniz yok.");
    }

    return { success: true };
  });

  // 5. Delete a practice exam
  server.delete("/v1/exams/:id", async (ctx: RequestContext): Promise<{ success: boolean }> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;
    if (!id) {
      throw createBadRequestError("Geçersiz deneme kimliği.");
    }

    const success = await repository.deleteExam(userId, id);
    if (!success) {
      throw createNotFoundError("Deneme bulunamadı veya silme yetkiniz yok.");
    }

    return { success: true };
  });
}
