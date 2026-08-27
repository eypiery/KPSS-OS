/**
 * @fileoverview Game domain public DTO contracts and read projections.
 */

export interface GameMetaDto {
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
}

export type HealthStatus = "ok" | "degraded" | "unhealthy";

export interface ComponentHealthCheck {
  status: "ok" | "failed" | "not_configured";
  latencyMs?: number;
  message?: string;
}

export interface GameHealthResponse {
  status: HealthStatus;
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  checks?: Record<string, ComponentHealthCheck>;
}

/**
 * Read-optimized question projection for future game consumers.
 * NOTE: Canonical question source is always CORE; this is a consumer projection.
 */
export interface GameQuestionProjection {
  questionId: string;
  subjectId: string;
  topicId: string;
  text: string;
  options: Array<{
    id: string;
    text: string;
  }>;
  difficulty?: "easy" | "medium" | "hard";
  timeLimitSeconds?: number;
}
