import type { RateLimitPolicy, WritePolicyName } from "./types";

export type { RateLimitPolicy, WritePolicyName };

/**
 * Explicit, auditable rate limiting policies per write operation domain.
 * Configured according to operational cost, security risk, and abuse surface.
 *
 * `failClosed` (default true) — on a limiter-backend (Core Postgres) outage the
 * write is REJECTED. This is the safe default for every abuse surface where a
 * blocked write is the conservative outcome. The single exception is
 * `auth_attempt`: there the blast radius of fail-closed is "every user locked
 * out of sign-in during a transient DB blip" (an outcome an attacker could even
 * aim for), and Supabase Auth keeps its own independent brute-force throttling
 * as a backstop — so that one policy fails OPEN for availability.
 */
export const WRITE_RATE_LIMIT_POLICIES: Record<WritePolicyName, RateLimitPolicy> = {
  // 1. Auth & password attempts — strict per-identity brute-force cap (5/min).
  //    Fails OPEN (see block comment): Supabase Auth's own throttling backstops.
  auth_attempt: {
    name: "auth_attempt",
    maxRequests: 5,
    windowSeconds: 60,
    failClosed: false,
  },

  // 2. High-impact irreversible account mutations (5/min)
  account_mutation: {
    name: "account_mutation",
    maxRequests: 5,
    windowSeconds: 60,
    failClosed: true,
  },

  // 3. AI Thread creation / management (10/min)
  ai_thread_mutation: {
    name: "ai_thread_mutation",
    maxRequests: 10,
    windowSeconds: 60,
    failClosed: true,
  },

  // 4. File / Photo uploads to storage (10/min)
  photo_upload: {
    name: "photo_upload",
    maxRequests: 10,
    windowSeconds: 60,
    failClosed: true,
  },

  // 5. Practice Exam creation & submissions (15/min)
  exam_write: {
    name: "exam_write",
    maxRequests: 15,
    windowSeconds: 60,
    failClosed: true,
  },

  // 6. Social post creation (manual / study shares) (15/min)
  social_post_create: {
    name: "social_post_create",
    maxRequests: 15,
    windowSeconds: 60,
    failClosed: true,
  },

  // 7. Social comments (20/min)
  social_comment_create: {
    name: "social_comment_create",
    maxRequests: 20,
    windowSeconds: 60,
    failClosed: true,
  },

  // 8. Settings & Profile updates (20/min)
  settings_write: {
    name: "settings_write",
    maxRequests: 20,
    windowSeconds: 60,
    failClosed: true,
  },

  // 9. Workbook card management (30/min)
  workbook_write: {
    name: "workbook_write",
    maxRequests: 30,
    windowSeconds: 60,
    failClosed: true,
  },

  // 10. Knowledge engine authoring (30/min)
  ke_mutation: {
    name: "ke_mutation",
    maxRequests: 30,
    windowSeconds: 60,
    failClosed: true,
  },

  // 11. Social interactions: likes, bookmarks, follows, blocks, read notifications (60/min)
  social_interaction: {
    name: "social_interaction",
    maxRequests: 60,
    windowSeconds: 60,
    failClosed: true,
  },

  // 12. Social content abuse reports (10/min)
  social_report: {
    name: "social_report",
    maxRequests: 10,
    windowSeconds: 60,
    failClosed: true,
  },

  // 13. Study progress: study sessions, wrong answers, SR reviews, topic completed, tasks (60/min)
  study_progress_write: {
    name: "study_progress_write",
    maxRequests: 60,
    windowSeconds: 60,
    failClosed: true,
  },

  // 14. Quick round game actions (60/min)
  game_play: {
    name: "game_play",
    maxRequests: 60,
    windowSeconds: 60,
    failClosed: true,
  },
};

export function getPolicy(name: WritePolicyName): RateLimitPolicy {
  const policy = WRITE_RATE_LIMIT_POLICIES[name];
  if (!policy) {
    throw new Error(`Unknown rate limit policy: ${name}`);
  }
  return policy;
}
