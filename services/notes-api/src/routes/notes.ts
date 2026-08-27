/**
 * @fileoverview Personal Study Notes REST routes (/v1/notes).
 */

import {
  createBadRequestError,
  createNotFoundError,
  type NoteDto,
  type NoteListResponse,
} from "@kpss/contracts";
import {
  HttpServer,
  RequestContext,
  requireAuthenticatedUser,
} from "@kpss/service-core";
import type { INotesRepository } from "../domain/types.js";
import {
  createNoteSchema,
  noteListFiltersSchema,
  updateNoteSchema,
} from "../domain/validation.js";

export function registerNotesRoutes(server: HttpServer, repository: INotesRepository): void {
  // 1. List notes with optional filters and search
  server.get("/v1/notes", async (ctx: RequestContext): Promise<NoteListResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const parsedFilters = noteListFiltersSchema.safeParse(ctx.query ?? {});
    const filters = parsedFilters.success ? parsedFilters.data : {};

    return repository.listNotes(userId, filters);
  });

  // 2. Get single note by ID (IDOR protected)
  server.get("/v1/notes/:id", async (ctx: RequestContext): Promise<NoteDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;
    if (!id) {
      throw createBadRequestError("Geçersiz not kimliği");
    }

    const note = await repository.getNoteById(userId, id);
    if (!note) {
      throw createNotFoundError("Not bulunamadı");
    }

    return note;
  });

  // 3. Create a new personal note
  server.post("/v1/notes", async (ctx: RequestContext): Promise<NoteDto> => {
    const { userId } = requireAuthenticatedUser(ctx);

    const parseResult = createNoteSchema.safeParse(ctx.body);
    if (!parseResult.success) {
      const issues = parseResult.error.issues.map((i) => i.message).join(", ");
      throw createBadRequestError(`Geçersiz veri: ${issues}`);
    }

    return repository.createNote(userId, parseResult.data);
  });

  // 4. Update an existing personal note (IDOR protected)
  server.put("/v1/notes/:id", async (ctx: RequestContext): Promise<NoteDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;
    if (!id) {
      throw createBadRequestError("Geçersiz not kimliği");
    }

    const parseResult = updateNoteSchema.safeParse(ctx.body);
    if (!parseResult.success) {
      const issues = parseResult.error.issues.map((i) => i.message).join(", ");
      throw createBadRequestError(`Geçersiz veri: ${issues}`);
    }

    const updated = await repository.updateNote(userId, id, parseResult.data);
    if (!updated) {
      throw createNotFoundError("Not bulunamadı veya güncelleme yetkiniz yok");
    }

    return updated;
  });

  // 5. Delete a personal note (IDOR protected)
  server.delete("/v1/notes/:id", async (ctx: RequestContext): Promise<{ success: boolean }> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;
    if (!id) {
      throw createBadRequestError("Geçersiz not kimliği");
    }

    const deleted = await repository.deleteNote(userId, id);
    if (!deleted) {
      throw createNotFoundError("Not bulunamadı veya silme yetkiniz yok");
    }

    return { success: true };
  });
}
