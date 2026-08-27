/**
 * @fileoverview Temporary Core Notes Adapter.
 * Provides a clean transitional repository implementation prior to NOTES-DB-A.
 *
 * Current Core DB audit revealed zero legacy personal user notes tables.
 * This adapter encapsulates the transitional repository seam and prevents direct DB imports in domain logic.
 */

import type {
  CreateNoteRequest,
  NoteDto,
  NoteListFilters,
  NoteListResponse,
  UpdateNoteRequest,
} from "@kpss/contracts";
import type { INotesRepository } from "../domain/types.js";
import { InMemoryNotesRepository } from "./in-memory-notes-adapter.js";

export class TemporaryCoreNotesAdapter implements INotesRepository {
  private inMemoryFallback: InMemoryNotesRepository;

  constructor() {
    this.inMemoryFallback = new InMemoryNotesRepository();
  }

  async createNote(userId: string, data: CreateNoteRequest): Promise<NoteDto> {
    return this.inMemoryFallback.createNote(userId, data);
  }

  async getNoteById(userId: string, id: string): Promise<NoteDto | null> {
    return this.inMemoryFallback.getNoteById(userId, id);
  }

  async listNotes(userId: string, filters?: NoteListFilters): Promise<NoteListResponse> {
    return this.inMemoryFallback.listNotes(userId, filters);
  }

  async updateNote(userId: string, id: string, data: UpdateNoteRequest): Promise<NoteDto | null> {
    return this.inMemoryFallback.updateNote(userId, id, data);
  }

  async deleteNote(userId: string, id: string): Promise<boolean> {
    return this.inMemoryFallback.deleteNote(userId, id);
  }
}

export function createTemporaryCoreNotesAdapter(): TemporaryCoreNotesAdapter {
  return new TemporaryCoreNotesAdapter();
}
