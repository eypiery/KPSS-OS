/**
 * @fileoverview Typed Edge Gateway Client for Standalone Notes Service.
 * Connects Next.js Server Components / Actions to Notes API on port 3007 (or configured URL).
 */

import type {
  CreateNoteRequest,
  NoteDto,
  NoteListFilters,
  NoteListResponse,
  NotesMetaDto,
  UpdateNoteRequest,
} from "@kpss/contracts";

export class NotesServiceClient {
  private baseUrl: string;
  private timeoutMs: number;

  constructor(options?: { baseUrl?: string; timeoutMs?: number }) {
    this.baseUrl = (
      options?.baseUrl ||
      process.env.NOTES_API_BASE_URL ||
      "http://127.0.0.1:3007"
    ).replace(/\/$/, "");
    this.timeoutMs = options?.timeoutMs ?? 4000;
  }

  private async fetchWithTimeout<T>(
    endpoint: string,
    options: RequestInit = {},
    authToken?: string,
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(options.headers as Record<string, string>),
    };

    if (authToken) {
      headers.Authorization = authToken.startsWith("Bearer ")
        ? authToken
        : `Bearer ${authToken}`;
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        throw new Error(
          `Notes API error (${response.status}): ${errorText || response.statusText}`,
        );
      }

      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  public async getMeta(): Promise<NotesMetaDto | null> {
    try {
      return await this.fetchWithTimeout<NotesMetaDto>("/v1/meta");
    } catch {
      return null;
    }
  }

  public async listNotes(
    authToken: string,
    filters?: NoteListFilters,
  ): Promise<NoteListResponse | null> {
    try {
      const params = new URLSearchParams();
      if (filters?.subjectId) params.set("subjectId", filters.subjectId);
      if (filters?.topicId) params.set("topicId", filters.topicId);
      if (filters?.tag) params.set("tag", filters.tag);
      if (filters?.search) params.set("search", filters.search);
      if (filters?.limit) params.set("limit", String(filters.limit));
      if (filters?.offset) params.set("offset", String(filters.offset));

      const qs = params.toString() ? `?${params.toString()}` : "";
      return await this.fetchWithTimeout<NoteListResponse>(
        `/v1/notes${qs}`,
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async getNote(authToken: string, id: string): Promise<NoteDto | null> {
    try {
      return await this.fetchWithTimeout<NoteDto>(
        `/v1/notes/${encodeURIComponent(id)}`,
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async createNote(
    authToken: string,
    payload: CreateNoteRequest,
  ): Promise<NoteDto | null> {
    try {
      return await this.fetchWithTimeout<NoteDto>(
        "/v1/notes",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async updateNote(
    authToken: string,
    id: string,
    payload: UpdateNoteRequest,
  ): Promise<NoteDto | null> {
    try {
      return await this.fetchWithTimeout<NoteDto>(
        `/v1/notes/${encodeURIComponent(id)}`,
        {
          method: "PUT",
          body: JSON.stringify(payload),
        },
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async deleteNote(authToken: string, id: string): Promise<boolean> {
    try {
      const res = await this.fetchWithTimeout<{ success: boolean }>(
        `/v1/notes/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
        },
        authToken,
      );
      return res?.success ?? false;
    } catch {
      return false;
    }
  }
}

export const notesServiceClient = new NotesServiceClient();
