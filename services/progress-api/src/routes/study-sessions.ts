/**
 * @fileoverview Study Session REST routes (/v1/study-sessions).
 */

import {
  createBadRequestError,
  createNotFoundError,
  type CreateStudySessionRequest,
  type StudySessionDto,
  type StudySessionSummaryDto,
  type UpdateStudySessionRequest,
} from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IStudySessionRepository } from "../domain/types.js";

export function registerStudySessionRoutes(server: HttpServer, repo: IStudySessionRepository): void {
  // GET /v1/study-sessions
  server.get("/v1/study-sessions", async (ctx: RequestContext): Promise<StudySessionDto[]> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const limit = ctx.query?.limit ? Number.parseInt(ctx.query.limit, 10) : undefined;
    const date = ctx.query?.date;

    if (limit !== undefined && (Number.isNaN(limit) || limit < 1 || limit > 200)) {
      throw createBadRequestError("Limit 1-200 arasında olmalıdır.");
    }

    return repo.listStudySessions(userId, { limit, date });
  });

  // POST /v1/study-sessions
  server.post("/v1/study-sessions", async (ctx: RequestContext): Promise<StudySessionSummaryDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = ctx.body as Partial<CreateStudySessionRequest> | undefined;

    if (
      !body ||
      !body.subjectId ||
      !body.topicId ||
      typeof body.questionCount !== "number" ||
      typeof body.correct !== "number" ||
      typeof body.wrong !== "number" ||
      typeof body.blank !== "number"
    ) {
      throw createBadRequestError("Eksik veya geçersiz çalışma kaydı verisi.");
    }

    if (body.questionCount < 0 || body.correct < 0 || body.wrong < 0 || body.blank < 0) {
      throw createBadRequestError("Soru sayıları negatif olamaz.");
    }

    if (body.correct + body.wrong + body.blank !== body.questionCount) {
      throw createBadRequestError("Doğru + yanlış + boş, toplam soru sayısına eşit olmalı.");
    }

    if (body.durationMin !== undefined && body.durationMin !== null && body.durationMin < 0) {
      throw createBadRequestError("Süre negatif olamaz.");
    }

    return repo.createStudySession(userId, {
      subjectId: String(body.subjectId),
      topicId: String(body.topicId),
      taskId: body.taskId ? String(body.taskId) : null,
      questionCount: body.questionCount,
      correct: body.correct,
      wrong: body.wrong,
      blank: body.blank,
      durationMin: body.durationMin ?? null,
      source: body.source ? String(body.source) : null,
      date: body.date,
    });
  });

  // PUT /v1/study-sessions/:id
  server.put("/v1/study-sessions/:id", async (ctx: RequestContext): Promise<{ success: boolean }> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;
    const body = ctx.body as Partial<UpdateStudySessionRequest> | undefined;

    if (!id || !body || !body.subjectId || !body.topicId || typeof body.questionCount !== "number") {
      throw createBadRequestError("Eksik veya geçersiz güncelleme verisi.");
    }

    if (body.questionCount < 0 || (body.correct ?? 0) < 0 || (body.wrong ?? 0) < 0 || (body.blank ?? 0) < 0) {
      throw createBadRequestError("Soru sayıları negatif olamaz.");
    }

    if ((body.correct ?? 0) + (body.wrong ?? 0) + (body.blank ?? 0) !== body.questionCount) {
      throw createBadRequestError("Doğru + yanlış + boş, toplam soru sayısına eşit olmalı.");
    }

    try {
      await repo.updateStudySession(userId, {
        id,
        subjectId: String(body.subjectId),
        topicId: String(body.topicId),
        taskId: body.taskId ? String(body.taskId) : null,
        questionCount: body.questionCount,
        correct: body.correct ?? 0,
        wrong: body.wrong ?? 0,
        blank: body.blank ?? 0,
        durationMin: body.durationMin ?? null,
        source: body.source ? String(body.source) : null,
      });
      return { success: true };
    } catch {
      throw createNotFoundError("Çalışma kaydı bulunamadı.");
    }
  });

  // DELETE /v1/study-sessions/:id
  server.delete("/v1/study-sessions/:id", async (ctx: RequestContext): Promise<{ success: boolean }> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;

    if (!id) {
      throw createBadRequestError("ID zorunludur.");
    }

    try {
      await repo.deleteStudySession(userId, id);
      return { success: true };
    } catch {
      throw createNotFoundError("Çalışma kaydı bulunamadı.");
    }
  });
}
