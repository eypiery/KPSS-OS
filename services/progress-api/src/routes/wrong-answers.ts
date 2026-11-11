/**
 * @fileoverview Wrong Answers (Yanlış Defteri) REST routes (/v1/wrong-answers).
 */

import {
  createBadRequestError,
  createNotFoundError,
  type CreateWrongAnswerRequest,
  type SetWrongAnswerPhotoRequest,
  type SetWrongAnswerPhotoResponse,
  type UpdateWrongAnswerRequest,
  type WrongAnswerDto,
  type WrongAnswerListResponse,
} from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IWrongAnswerRepository } from "../domain/types.js";
import { mutationOptionsFromRequest } from "./study-session-event-context.js";

export function registerWrongAnswerRoutes(server: HttpServer, repo: IWrongAnswerRepository): void {
  // GET /v1/wrong-answers  (optional ?ids=a,b,c for a bounded batch read)
  server.get("/v1/wrong-answers", async (ctx: RequestContext): Promise<WrongAnswerListResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const status = ctx.query?.status;
    const subjectId = ctx.query?.subjectId;
    const limit = ctx.query?.limit ? Number.parseInt(ctx.query.limit, 10) : undefined;
    const ids = ctx.query?.ids
      ? ctx.query.ids.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 500)
      : undefined;

    const items = await repo.listWrongAnswers(userId, { status, subjectId, limit, ids });
    return { items, total: items.length };
  });

  // PUT /v1/wrong-answers/:id/photo — set/clear photo_path only.
  server.put("/v1/wrong-answers/:id/photo", async (ctx: RequestContext): Promise<SetWrongAnswerPhotoResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;
    if (!id || typeof id !== "string") {
      throw createBadRequestError("Geçersiz kayıt kimliği.");
    }
    const body = ctx.body as Partial<SetWrongAnswerPhotoRequest> | undefined;
    if (!body || !("photoPath" in body) || (body.photoPath !== null && typeof body.photoPath !== "string")) {
      throw createBadRequestError("photoPath (string | null) zorunludur.");
    }
    const ok = await repo.setPhotoPath(userId, id, body.photoPath ?? null);
    if (!ok) {
      throw createNotFoundError("Yanlış kaydı bulunamadı.");
    }
    return { ok: true };
  });

  // GET /v1/wrong-answers/:id
  server.get("/v1/wrong-answers/:id", async (ctx: RequestContext): Promise<WrongAnswerDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;

    if (!id || typeof id !== "string") {
      throw createBadRequestError("Geçersiz kayıt kimliği.");
    }

    const item = await repo.getWrongAnswer(userId, id);
    if (!item) {
      throw createNotFoundError("Yanlış kaydı bulunamadı.");
    }

    return item;
  });

  // POST /v1/wrong-answers
  server.post("/v1/wrong-answers", async (ctx: RequestContext): Promise<{ id: string }> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = ctx.body as Partial<CreateWrongAnswerRequest> | undefined;

    if (!body || !body.subjectId || !body.topicId || !body.mistakeReason || !body.correctReasoning) {
      throw createBadRequestError("Eksik veya geçersiz form verisi.");
    }

    return repo.createWrongAnswer(userId, {
      subjectId: String(body.subjectId),
      topicId: String(body.topicId),
      source: body.source ? String(body.source) : null,
      difficulty: body.difficulty ?? "orta",
      mistakeReason: String(body.mistakeReason),
      correctReasoning: String(body.correctReasoning),
      tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
      photoPath: body.photoPath ? String(body.photoPath) : null,
    }, mutationOptionsFromRequest(ctx));
  });

  // PUT /v1/wrong-answers/:id
  server.put("/v1/wrong-answers/:id", async (ctx: RequestContext): Promise<{ ok: boolean }> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;
    const body = ctx.body as Partial<UpdateWrongAnswerRequest> | undefined;

    if (!id || !body || !body.subjectId || !body.topicId || !body.mistakeReason || !body.correctReasoning) {
      throw createBadRequestError("Eksik veya geçersiz güncelleme verisi.");
    }

    await repo.updateWrongAnswer(userId, {
      id,
      subjectId: String(body.subjectId),
      topicId: String(body.topicId),
      source: body.source ? String(body.source) : null,
      difficulty: body.difficulty ?? "orta",
      mistakeReason: String(body.mistakeReason),
      correctReasoning: String(body.correctReasoning),
      tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
    });

    return { ok: true };
  });

  // DELETE /v1/wrong-answers/:id
  server.delete("/v1/wrong-answers/:id", async (ctx: RequestContext): Promise<{ ok: boolean }> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;

    if (!id || typeof id !== "string") {
      throw createBadRequestError("Geçersiz kayıt kimliği.");
    }

    await repo.deleteWrongAnswer(userId, id, mutationOptionsFromRequest(ctx));
    return { ok: true };
  });
}
