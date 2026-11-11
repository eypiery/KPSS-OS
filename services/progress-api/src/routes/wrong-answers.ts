/**
 * @fileoverview Wrong Answers (Yanlış Defteri) REST routes (/v1/wrong-answers).
 */

import {
  createBadRequestError,
  createCausalWriteRecorder,
  createNotFoundError,
  withCausalWrite,
  type WithCausalWrite,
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
  // W4-R: additively reports `causal` (the caller's `review.item.changed` of the auto-created SR item,
  // `progress.review_items`) — the item feeds the dashboard's review tiles once it is due.
  server.post("/v1/wrong-answers", async (ctx: RequestContext): Promise<WithCausalWrite<{ id: string }>> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = ctx.body as Partial<CreateWrongAnswerRequest> | undefined;

    if (!body || !body.subjectId || !body.topicId || !body.mistakeReason || !body.correctReasoning) {
      throw createBadRequestError("Eksik veya geçersiz form verisi.");
    }

    const causal = createCausalWriteRecorder();
    const created = await repo.createWrongAnswer(userId, {
      subjectId: String(body.subjectId),
      topicId: String(body.topicId),
      source: body.source ? String(body.source) : null,
      difficulty: body.difficulty ?? "orta",
      mistakeReason: String(body.mistakeReason),
      correctReasoning: String(body.correctReasoning),
      tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
      photoPath: body.photoPath ? String(body.photoPath) : null,
    }, mutationOptionsFromRequest(ctx, causal));
    return withCausalWrite({ id: created.id }, causal);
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
  // W4-R: additively reports `causal` (the caller's last `review.item.changed` tombstone) when the delete removed due-able
  // review items of the caller — they feed the dashboard's at-risk and review-count tiles. Nothing removed: no field.
  server.delete("/v1/wrong-answers/:id", async (ctx: RequestContext): Promise<WithCausalWrite<{ ok: boolean }>> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;

    if (!id || typeof id !== "string") {
      throw createBadRequestError("Geçersiz kayıt kimliği.");
    }

    const causal = createCausalWriteRecorder();
    await repo.deleteWrongAnswer(userId, id, mutationOptionsFromRequest(ctx, causal));
    return withCausalWrite({ ok: true }, causal);
  });
}
