/**
 * @fileoverview Domain Interfaces and Repository Ports for Notes Service.
 * Follows Hexagonal Architecture: Repository port defines data access boundaries.
 */

import type {
  CreateNoteRequest,
  NoteDto,
  NoteListFilters,
  NoteListResponse,
  UpdateNoteRequest,
} from "@kpss/contracts";

export interface INotesRepository {
  createNote(userId: string, data: CreateNoteRequest): Promise<NoteDto>;
  getNoteById(userId: string, id: string): Promise<NoteDto | null>;
  listNotes(userId: string, filters?: NoteListFilters): Promise<NoteListResponse>;
  updateNote(userId: string, id: string, data: UpdateNoteRequest): Promise<NoteDto | null>;
  deleteNote(userId: string, id: string): Promise<boolean>;
}
