export type WritePolicyName =
  | "auth_attempt"
  | "account_mutation"
  | "ai_thread_mutation"
  | "photo_upload"
  | "exam_write"
  | "social_post_create"
  | "social_comment_create"
  | "social_interaction"
  | "social_report"
  | "settings_write"
  | "study_progress_write"
  | "game_play"
  | "workbook_write"
  | "ke_mutation";

export interface RateLimitPolicy {
  name: WritePolicyName;
  maxRequests: number;
  windowSeconds: number;
  /**
   * Fail-closed behavior on storage failure. Defaults to true for security.
   */
  failClosed?: boolean;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds?: number;
  currentCount: number;
  windowSeconds: number;
}
