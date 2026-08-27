/**
 * @fileoverview Domain Data Transfer Objects (DTOs) for Standalone Personal Study Notes Service.
 * Defines contracts for user-generated personal note taking, organization, and search.
 *
 * Physical Isolation: User-authored personal notes are isolated from canonical educational content.
 */

// ============================================================================
// NOTE ENTITY DTOS
// ============================================================================

export interface NoteDto {
  id: string;
  userId: string;
  title: string;
  content: string;
  subjectId?: string | null;
  topicId?: string | null;
  tags: string[];
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NoteSummaryDto {
  id: string;
  userId: string;
  title: string;
  subjectId?: string | null;
  topicId?: string | null;
  tags: string[];
  isPinned: boolean;
  contentPreview: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// REQUEST & RESPONSE CONTRACTS
// ============================================================================

export interface CreateNoteRequest {
  title: string;
  content: string;
  subjectId?: string | null;
  topicId?: string | null;
  tags?: string[];
  isPinned?: boolean;
}

export interface UpdateNoteRequest {
  title?: string;
  content?: string;
  subjectId?: string | null;
  topicId?: string | null;
  tags?: string[];
  isPinned?: boolean;
}

export interface NoteListFilters {
  subjectId?: string;
  topicId?: string;
  tag?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface NoteListResponse {
  items: NoteDto[];
  totalCount: number;
}

// ============================================================================
// META & HEALTH
// ============================================================================

export interface NotesMetaDto {
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  capabilities: {
    notesCrud: boolean;
    search: boolean;
    pinning: boolean;
  };
}
