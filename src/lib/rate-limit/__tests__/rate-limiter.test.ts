import { describe, it, expect } from "vitest";
import {
  WRITE_RATE_LIMIT_POLICIES,
  getPolicy,
  type WritePolicyName,
} from "../policies";
import { RateLimitedError, isRateLimitedError } from "../errors";

describe("Rate Limiting Policies & Error Definitions", () => {
  it("defines explicit, auditable policies for all write domains", () => {
    const requiredPolicies: WritePolicyName[] = [
      "auth_attempt",
      "account_mutation",
      "ai_thread_mutation",
      "photo_upload",
      "exam_write",
      "social_post_create",
      "social_comment_create",
      "social_interaction",
      "social_report",
      "settings_write",
      "study_progress_write",
      "game_play",
      "workbook_write",
      "ke_mutation",
    ];

    for (const name of requiredPolicies) {
      const policy = getPolicy(name);
      expect(policy).toBeDefined();
      expect(policy.maxRequests).toBeGreaterThan(0);
      expect(policy.windowSeconds).toBeGreaterThan(0);
      expect(policy.name).toBe(name);
    }

    // The exported record must contain EXACTLY these policies — nothing stale,
    // nothing missing.
    expect(Object.keys(WRITE_RATE_LIMIT_POLICIES).sort()).toEqual([...requiredPolicies].sort());
    for (const [key, policy] of Object.entries(WRITE_RATE_LIMIT_POLICIES)) {
      expect(policy.name).toBe(key);
    }

    // Every abuse surface fails CLOSED on a limiter-backend outage — except
    // `auth_attempt`, which fails OPEN so a Core DB blip cannot lock every user
    // out of sign-in (Supabase Auth throttling is the backstop there).
    for (const [key, policy] of Object.entries(WRITE_RATE_LIMIT_POLICIES)) {
      expect(policy.failClosed, `${key} failClosed`).toBe(key !== "auth_attempt");
    }
  });

  it("assigns strict limits to expensive / auth operations and higher limits to idempotent study writes", () => {
    const authPolicy = getPolicy("auth_attempt");
    const accountPolicy = getPolicy("account_mutation");
    const studyPolicy = getPolicy("study_progress_write");
    const socialPostPolicy = getPolicy("social_post_create");

    expect(authPolicy.maxRequests).toBeLessThanOrEqual(10);
    expect(accountPolicy.maxRequests).toBeLessThanOrEqual(10);
    expect(socialPostPolicy.maxRequests).toBeLessThan(studyPolicy.maxRequests);
    expect(studyPolicy.maxRequests).toBeGreaterThanOrEqual(30);
  });

  it("RateLimitedError identifies as a DomainError with structured code and retry-after", () => {
    const err = new RateLimitedError(45);
    expect(err.name).toBe("RateLimitedError");
    expect(err.code).toBe("RATE_LIMITED");
    expect(err.isDomainError).toBe(true);
    expect(err.retryAfterSeconds).toBe(45);
    expect(err.message).toMatch(/fazla istek/i);
    expect(isRateLimitedError(err)).toBe(true);
  });

  it("isRateLimitedError returns false for regular errors", () => {
    expect(isRateLimitedError(new Error("Random error"))).toBe(false);
    expect(isRateLimitedError(null)).toBe(false);
    expect(isRateLimitedError(undefined)).toBe(false);
  });
});
