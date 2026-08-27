/**
 * @fileoverview Domain Validation Schemas for Notes Service.
 * Validates payload constraints to protect against malicious input and excessive payloads.
 */

import { z } from "zod";

export const createNoteSchema = z.object({
  title: z.string().trim().min(1, "Not başlığı boş olamaz").max(200, "Not başlığı en fazla 200 karakter olabilir"),
  content: z.string().max(50000, "Not içeriği en fazla 50.000 karakter olabilir"),
  subjectId: z.string().trim().max(50).nullable().optional(),
  topicId: z.string().trim().max(100).nullable().optional(),
  tags: z
    .array(z.string().trim().min(1).max(30))
    .max(10, "En fazla 10 etiket eklenebilir")
    .optional()
    .default([]),
  isPinned: z.boolean().optional().default(false),
});

export const updateNoteSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  content: z.string().max(50000).optional(),
  subjectId: z.string().trim().max(50).nullable().optional(),
  topicId: z.string().trim().max(100).nullable().optional(),
  tags: z
    .array(z.string().trim().min(1).max(30))
    .max(10, "En fazla 10 etiket eklenebilir")
    .optional(),
  isPinned: z.boolean().optional(),
});

export const noteListFiltersSchema = z.object({
  subjectId: z.string().optional(),
  topicId: z.string().optional(),
  tag: z.string().optional(),
  search: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).optional().default(50),
  offset: z.coerce.number().min(0).optional().default(0),
});
