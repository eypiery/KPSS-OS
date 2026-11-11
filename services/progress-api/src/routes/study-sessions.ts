/**
 * @fileoverview Study Session REST routes (/v1/study-sessions).
 * Physical Isolation: Exposes impact envelope for cross-domain orchestration.
 */

import {
  createBadRequestError,
  createCausalWriteRecorder,
  createNotFoundError,
  withCausalWrite,
  type WithCausalWrite,
  type CreateStudySessionRequest,
  type CreateStudySessionResponse,
  type DeleteStudySessionResponse,
  type StudySessionDto,
  type TaskQuestionCountResponse,
  type UpdateStudySessionRequest,
  type UpdateStudySessionResponse,
} from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IStudySessionRepository } from "../domain/types.js";
import { mutationOptionsFromRequest } from "./study-session-event-context.js";

export function registerStudySessionRoutes(server: HttpServer, repo: IStudySessionRepository): void {
  // GET /v1/study-sessions
  server.get("/v1/study-sessions", async (ctx: RequestContext): Promise<StudySessionDto[]> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const limit = ctx.query?.limit ? Number.parseInt(ctx.query.limit, 10) : undefined;
    const date = ctx.query?.date;
    const taskId = ctx.query?.taskId;

    if (limit !== undefined && (Number.isNaN(limit) || limit < 1 || limit > 200)) {
      throw createBadRequestError("Limit 1-200 arasında olmalıdır.");
    }

    return repo.listStudySessions(userId, { limit, date, taskId });
  });

  // GET /v1/study-sessions/tasks/:taskId/total-questions
  server.get(
    "/v1/study-sessions/tasks/:taskId/total-questions",
    async (ctx: RequestContext): Promise<TaskQuestionCountResponse> => {
      const { userId } = requireAuthenticatedUser(ctx);
      const taskId = ctx.params?.taskId;

      if (!taskId) {
        throw createBadRequestError("taskId parametresi zorunludur.");
      }

      const totalQuestions = await repo.getTaskQuestionCount(userId, taskId);
      return { taskId, totalQuestions };
    },
  );

  // POST /v1/study-sessions/tasks/batch-total-questions
  server.post(
    "/v1/study-sessions/tasks/batch-total-questions",
    async (ctx: RequestContext): Promise<{ counts: Record<string, number> }> => {
      const { userId } = requireAuthenticatedUser(ctx);
      const body = ctx.body as { taskIds?: string[] } | undefined;
      const taskIds = body?.taskIds;

      if (!Array.isArray(taskIds)) {
        throw createBadRequestError("taskIds dizisi zorunludur.");
      }

      const map = await repo.getBatchTaskQuestionCounts(userId, taskIds);
      const counts: Record<string, number> = {};
      for (const [id, count] of map.entries()) {
        counts[id] = count;
      }
      return { counts };
    },
  );

  // POST /v1/study-sessions — W4-R: additively reports `causal` (the creation's `study.session.changed` event).
  server.post("/v1/study-sessions", async (ctx: RequestContext): Promise<WithCausalWrite<CreateStudySessionResponse>> => {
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

    const causal = createCausalWriteRecorder();
    const created = await repo.createStudySession(
      userId,
      {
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
      },
      // §M9.3 — thread ONLY the transport-neutral request lineage computed once
      // at ingress; the repository never sees headers / RequestContext.
      // W4-R — plus the per-request causal recorder.
      ctx.lineage
        ? {
            eventContext: {
              correlationId: ctx.lineage.correlationId,
              causationId: ctx.lineage.causationId,
              traceparent: ctx.lineage.traceparent,
              tracestate: ctx.lineage.tracestate,
            },
            causal,
          }
        : { causal },
    );
    return withCausalWrite(created, causal);
  });

  // PUT /v1/study-sessions/:id — W4-R: additively reports `causal`.
  server.put("/v1/study-sessions/:id", async (ctx: RequestContext): Promise<WithCausalWrite<UpdateStudySessionResponse>> => {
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
      const causal = createCausalWriteRecorder();
      const impact = await repo.updateStudySession(
        userId,
        {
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
        },
        mutationOptionsFromRequest(ctx, causal),
      );
      return withCausalWrite({ success: true, impact }, causal);
    } catch {
      throw createNotFoundError("Çalışma kaydı bulunamadı.");
    }
  });

  // DELETE /v1/study-sessions/:id — W4-R: additively reports `causal`.
  server.delete("/v1/study-sessions/:id", async (ctx: RequestContext): Promise<WithCausalWrite<DeleteStudySessionResponse>> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;

    if (!id) {
      throw createBadRequestError("ID zorunludur.");
    }

    try {
      const causal = createCausalWriteRecorder();
      const impact = await repo.deleteStudySession(userId, id, mutationOptionsFromRequest(ctx, causal));
      return withCausalWrite({ success: true, impact }, causal);
    } catch {
      throw createNotFoundError("Çalışma kaydı bulunamadı.");
    }
  });
}
