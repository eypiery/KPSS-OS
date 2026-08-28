/**
 * @fileoverview User-facing AI Coach thread and message routes (/v1/threads).
 * Physical Isolation: Routes directly to IAiPersistenceRepository.
 * Strict JWT authentication and two-user isolation.
 */

import {
  createBadRequestError,
  createNotFoundError,
  createUnauthorizedError,
  type AiCoachMessageDto,
  type AiCoachThreadDto,
  type AiThreadMessagesResponse,
  type AppendAiMessageRequest,
  type CreateAiThreadRequest,
  type UpdateAiThreadRequest,
} from "@kpss/contracts";
import type { HttpServer, RequestContext } from "@kpss/service-core";
import type { IAiPersistenceRepository } from "../domain/types.js";

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function requireUserId(ctx: RequestContext): string {
  const userId = ctx.user?.sub;
  if (!userId || !UUID_RE.test(userId)) {
    throw createUnauthorizedError("Giriş yapmanız gerekmektedir.");
  }
  return userId;
}

export function registerThreadRoutes(
  server: HttpServer,
  repo: IAiPersistenceRepository
): void {
  // 1. POST /v1/threads — Create a new thread
  server.post(
    "/v1/threads",
    async (ctx: RequestContext): Promise<AiCoachThreadDto> => {
      const userId = requireUserId(ctx);
      const body = ctx.body as Partial<CreateAiThreadRequest> | undefined;
      return await repo.createThread(userId, body?.title);
    }
  );

  // 2. GET /v1/threads — List threads
  server.get(
    "/v1/threads",
    async (ctx: RequestContext): Promise<{ threads: AiCoachThreadDto[] }> => {
      const userId = requireUserId(ctx);
      const limit = ctx.query?.limit ? parseInt(ctx.query.limit, 10) : undefined;
      const cursor = ctx.query?.cursor;
      const threads = await repo.listThreads(userId, { limit, cursor });
      return { threads };
    }
  );

  // 3. GET /v1/threads/:id — Get thread by id
  server.get(
    "/v1/threads/:id",
    async (ctx: RequestContext): Promise<AiCoachThreadDto> => {
      const userId = requireUserId(ctx);
      const threadId = ctx.params?.id;
      if (!threadId || !UUID_RE.test(threadId)) {
        throw createBadRequestError("Geçersiz thread ID.");
      }

      const thread = await repo.getThreadById(userId, threadId);
      if (!thread) {
        throw createNotFoundError("Konuşma dizisi bulunamadı.");
      }
      return thread;
    }
  );

  // 4. PATCH /v1/threads/:id — Update thread title
  server.patch(
    "/v1/threads/:id",
    async (ctx: RequestContext): Promise<AiCoachThreadDto> => {
      const userId = requireUserId(ctx);
      const threadId = ctx.params?.id;
      if (!threadId || !UUID_RE.test(threadId)) {
        throw createBadRequestError("Geçersiz thread ID.");
      }

      const body = ctx.body as Partial<UpdateAiThreadRequest> | undefined;
      if (!body?.title || typeof body.title !== "string" || body.title.trim().length === 0) {
        throw createBadRequestError("Başlık (title) gereklidir.");
      }

      const updated = await repo.updateThreadTitle(userId, threadId, body.title);
      if (!updated) {
        throw createNotFoundError("Konuşma dizisi bulunamadı.");
      }
      return updated;
    }
  );

  // 5. DELETE /v1/threads/:id — Delete thread
  server.delete(
    "/v1/threads/:id",
    async (ctx: RequestContext): Promise<{ success: true }> => {
      const userId = requireUserId(ctx);
      const threadId = ctx.params?.id;
      if (!threadId || !UUID_RE.test(threadId)) {
        throw createBadRequestError("Geçersiz thread ID.");
      }

      const deleted = await repo.deleteThread(userId, threadId);
      if (!deleted) {
        throw createNotFoundError("Konuşma dizisi bulunamadı.");
      }
      return { success: true };
    }
  );

  // 6. GET /v1/threads/:id/messages — List messages in thread
  server.get(
    "/v1/threads/:id/messages",
    async (ctx: RequestContext): Promise<AiThreadMessagesResponse> => {
      const userId = requireUserId(ctx);
      const threadId = ctx.params?.id;
      if (!threadId || !UUID_RE.test(threadId)) {
        throw createBadRequestError("Geçersiz thread ID.");
      }

      const limit = ctx.query?.limit ? parseInt(ctx.query.limit, 10) : undefined;
      const cursor = ctx.query?.cursor;

      try {
        return await repo.listMessages(userId, threadId, { limit, cursor });
      } catch {
        throw createNotFoundError("Konuşma dizisi bulunamadı veya erişim yetkiniz yok.");
      }
    }
  );

  // 7. POST /v1/threads/:id/messages — Append message to thread
  server.post(
    "/v1/threads/:id/messages",
    async (ctx: RequestContext): Promise<AiCoachMessageDto> => {
      const userId = requireUserId(ctx);
      const threadId = ctx.params?.id;
      if (!threadId || !UUID_RE.test(threadId)) {
        throw createBadRequestError("Geçersiz thread ID.");
      }

      const body = ctx.body as Partial<AppendAiMessageRequest> | undefined;
      if (!body?.role || (body.role !== "user" && body.role !== "assistant")) {
        throw createBadRequestError("Geçersiz rol: 'user' veya 'assistant' olmalıdır.");
      }
      if (!body?.content || typeof body.content !== "string" || body.content.trim().length === 0) {
        throw createBadRequestError("Mesaj içeriği gereklidir.");
      }

      try {
        return await repo.appendMessage(userId, threadId, {
          role: body.role,
          content: body.content,
        });
      } catch {
        throw createNotFoundError("Konuşma dizisi bulunamadı veya erişim yetkiniz yok.");
      }
    }
  );
}
