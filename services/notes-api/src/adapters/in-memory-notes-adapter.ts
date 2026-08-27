/**
 * @fileoverview In-Memory Notes Repository Adapter for hermetic unit testing and standalone test isolation.
 */

import { randomUUID } from "node:crypto";
import type {
  CreateNoteRequest,
  NoteDto,
  NoteListFilters,
  NoteListResponse,
  UpdateNoteRequest,
} from "@kpss/contracts";
import type { INotesRepository } from "../domain/types.js";

export class InMemoryNotesRepository implements INotesRepository {
  private notes = new Map<string, NoteDto>();

  async createNote(userId: string, data: CreateNoteRequest): Promise<NoteDto> {
    const now = new Date().toISOString();
    const id = randomUUID();

    const note: NoteDto = {
      id,
      userId,
      title: data.title,
      content: data.content,
      subjectId: data.subjectId ?? null,
      topicId: data.topicId ?? null,
      tags: data.tags ?? [],
      isPinned: data.isPinned ?? false,
      createdAt: now,
      updatedAt: now,
    };

    this.notes.set(id, note);
    return { ...note };
  }

  async getNoteById(userId: string, id: string): Promise<NoteDto | null> {
    const note = this.notes.get(id);
    if (!note || note.userId !== userId) {
      return null;
    }
    return { ...note };
  }

  async listNotes(userId: string, filters?: NoteListFilters): Promise<NoteListResponse> {
    let items = Array.from(this.notes.values()).filter((n) => n.userId === userId);

    if (filters?.subjectId) {
      items = items.filter((n) => n.subjectId?.toLowerCase() === filters.subjectId?.toLowerCase());
    }

    if (filters?.topicId) {
      items = items.filter((n) => n.topicId?.toLowerCase() === filters.topicId?.toLowerCase());
    }

    if (filters?.tag) {
      items = items.filter((n) => n.tags.some((t) => t.toLowerCase() === filters.tag?.toLowerCase()));
    }

    if (filters?.search) {
      const q = filters.search.toLowerCase();
      items = items.filter((n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q));
    }

    // Sort: pinned notes first, then latest updated
    items.sort((a, b) => {
      if (a.isPinned !== b.isPinned) {
        return a.isPinned ? -1 : 1;
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    const totalCount = items.length;
    const offset = filters?.offset ?? 0;
    const limit = filters?.limit ?? 50;
    const paginated = items.slice(offset, offset + limit);

    return {
      items: paginated.map((n) => ({ ...n })),
      totalCount,
    };
  }

  async updateNote(userId: string, id: string, data: UpdateNoteRequest): Promise<NoteDto | null> {
    const note = this.notes.get(id);
    if (!note || note.userId !== userId) {
      return null;
    }

    const updated: NoteDto = {
      ...note,
      title: data.title !== undefined ? data.title : note.title,
      content: data.content !== undefined ? data.content : note.content,
      subjectId: data.subjectId !== undefined ? data.subjectId : note.subjectId,
      topicId: data.topicId !== undefined ? data.topicId : note.topicId,
      tags: data.tags !== undefined ? data.tags : note.tags,
      isPinned: data.isPinned !== undefined ? data.isPinned : note.isPinned,
      updatedAt: new Date().toISOString(),
    };

    this.notes.set(id, updated);
    return { ...updated };
  }

  async deleteNote(userId: string, id: string): Promise<boolean> {
    const note = this.notes.get(id);
    if (!note || note.userId !== userId) {
      return false;
    }
    return this.notes.delete(id);
  }

  // Testing helper
  public clear(): void {
    this.notes.clear();
  }
}

export function createInMemoryNotesRepository(): InMemoryNotesRepository {
  return new InMemoryNotesRepository();
}
