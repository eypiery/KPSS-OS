/**
 * @fileoverview E1-C — the `/api/ai-coach/ask` streaming route is learner-only.
 * Proves the auth layer runs BEFORE any AI-provider work and cannot be bypassed
 * by a body-supplied user id. Uses `vi.spyOn` on the canonical auth + core
 * helpers (same pattern as red-metrics.test.ts / ai-coach.integration.test.ts) —
 * no DB, no real provider.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as serverAuth from "@/lib/supabase/server";
import * as coach from "@/application/ai/coach";
import * as rateLimit from "@/lib/rate-limit";
import { POST as aiCoachAskPost } from "../route";

function post(body: unknown): Request {
  return new Request("http://localhost:3000/api/ai-coach/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("E1-C · /api/ai-coach/ask — learner-only auth contract", () => {
  it("unauthenticated POST → 401, and askAiCoachCore is NEVER invoked", async () => {
    vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue(null);
    const coreSpy = vi.spyOn(coach, "askAiCoachCore");

    const res = await aiCoachAskPost(post({ message: "ping" }));

    expect(res.status).toBe(401);
    expect(coreSpy).not.toHaveBeenCalled();
  });

  it("401 body carries only a generic message — no learner data / token / URL", async () => {
    vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue(null);

    const res = await aiCoachAskPost(post({ message: "ping" }));
    const text = await res.text();

    expect(text).toContain("Oturum bulunamadı.");
    expect(text).not.toMatch(/postgres(ql)?:\/\/|eyJ[A-Za-z0-9_-]{10,}\.|service_role|supabase\.co/i);
  });

  it("an invalid / unresolvable identity is treated exactly like no session (401)", async () => {
    // getAuthenticatedUser already collapses expired/invalid claims to null;
    // the route must not distinguish — still 401, still no core call.
    vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue(null);
    const coreSpy = vi.spyOn(coach, "askAiCoachCore");

    const res = await aiCoachAskPost(post({ message: "ping" }));

    expect(res.status).toBe(401);
    expect(coreSpy).not.toHaveBeenCalled();
  });

  it("a body-supplied `userId` cannot impersonate — the route passes ONLY the session id to core", async () => {
    const sessionId = "11111111-1111-4111-8111-111111111111";
    const attackerId = "99999999-9999-4999-8999-999999999999";
    vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue({ id: sessionId, email: null });
    vi.spyOn(rateLimit, "checkWriteRateLimit").mockResolvedValue({ allowed: true } as never);
    const coreSpy = vi
      .spyOn(coach, "askAiCoachCore")
      .mockResolvedValue({ threadId: "t", message: { role: "assistant", content: "" }, usage: {} } as never);

    // extra keys in the body are ignored by askAiCoachStreamSchema
    const res = await aiCoachAskPost(post({ message: "ping", userId: attackerId, user_id: attackerId }));

    // stream established for the authenticated learner
    expect(res.status).toBe(200);
    expect(coreSpy).toHaveBeenCalledTimes(1);
    expect(coreSpy.mock.calls[0][0]).toBe(sessionId);
    expect(JSON.stringify(coreSpy.mock.calls[0])).not.toContain(attackerId);
  });

  it("a valid authenticated learner is NOT rejected by the auth layer", async () => {
    vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      email: null,
    });
    vi.spyOn(rateLimit, "checkWriteRateLimit").mockResolvedValue({ allowed: true } as never);
    vi.spyOn(coach, "askAiCoachCore").mockResolvedValue({
      threadId: "t",
      message: { role: "assistant", content: "hi" },
      usage: {},
    } as never);

    const res = await aiCoachAskPost(post({ message: "ping" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/x-ndjson");
  });
});
