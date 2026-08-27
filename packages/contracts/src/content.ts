/**
 * @fileoverview Cross-service contracts and DTOs for Content Service.
 * Separates public browser-safe metadata from internal authoritative game question DTOs.
 */

import type { HealthStatus, ComponentHealthCheck } from "./game.js";

// ============================================================================
// Public / Browser-Safe Content DTOs (No answer keys or scoring metadata)
// ============================================================================

export interface ContentSubjectDto {
  slug: string;
  label: string;
  itemCount: number;
  topicsCount: number;
}

export interface ContentTopicSummaryDto {
  slug: string;
  title: string;
  itemCount: number;
  subjectSlug: string;
}

export interface ContentSectionOutlineDto {
  step: number;
  title: string;
  rule: string;
}

export interface ContentTopicDetailDto {
  slug: string;
  title: string;
  subjectSlug: string;
  subjectLabel: string;
  itemCount: number;
  sections: ContentSectionOutlineDto[];
}

export interface ContentVersionDto {
  version: string;
  revision: string;
  totalQuestions: number;
  totalTopics: number;
}

export interface ContentCatalogSummaryDto {
  totalItems: number;
  totalTopics: number;
  subjects: {
    slug: string;
    label: string;
    itemCount: number;
    topics: { slug: string; title: string; itemCount: number }[];
  }[];
}

export interface ContentMetaDto {
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  contentVersion: ContentVersionDto;
  capabilities: {
    subjects: boolean;
    topics: boolean;
    outlines: boolean;
    gameQuestionSets: boolean;
  };
}

export interface ContentHealthResponse {
  status: HealthStatus;
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  checks?: Record<string, ComponentHealthCheck>;
}

// ============================================================================
// Internal Server-to-Server Game Question DTOs (Authoritative answers)
// ============================================================================

export interface GameQuestionSetRequest {
  mode: "karisik" | "ders" | "konu";
  subjectSlug?: string;
  topicSlug?: string;
  count?: number;
  runId?: string;
}

export interface GameQuestionInternalDto {
  id: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  shape: "metin" | "sayi" | "yil" | "tarih";
  explanation: { kind: "kural" | "hata"; text: string };
  timeLimitMs: number;
  href: string;
}

export interface GameQuestionSetResponse {
  runId: string;
  scope:
    | { mode: "karisik" }
    | { mode: "ders"; subjectSlug: string }
    | { mode: "konu"; subjectSlug: string; topicSlug: string };
  scopeLabel: string;
  items: GameQuestionInternalDto[];
  contentVersion: string;
}
