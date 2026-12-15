import { expect, test, type APIResponse } from "@playwright/test";
import { loginAsStubLearner } from "../support/login";

test.describe("FP-J3 [CJ-AI-TUTOR] Stub-mode AI tutor interactive streaming contract", () => {
  test(
    '[CJ-AI-TUTOR] (mirrors e2e/migration-critical-journeys.spec.ts: "[CJ-AI-TUTOR] an authenticated tutor request returns the learner-safe streaming contract")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-AI-TUTOR" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-AI-TUTOR] an authenticated tutor request returns the learner-safe streaming contract"',
        },
      ],
    },
    async ({ page, request }) => {
      await test.step("unauthenticated POST /api/ai-coach/ask is fail-closed (401)", async () => {
        const unauthRes = await request.post("/api/ai-coach/ask", {
          data: { message: "ping" },
          maxRedirects: 0,
        });
        expect(unauthRes.status()).toBe(401);
      });

      await loginAsStubLearner(page);

      await page.goto("/koc", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/koc/);

      const res: APIResponse = await page.request.post("/api/ai-coach/ask", {
        data: { message: "TYT matematik çalışma stratejisi için tek cümlelik ipucu ver." },
      });
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"] ?? "").toContain("x-ndjson");

      const body = await res.text();
      const lines = body
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      const kinds = new Set(lines.map((l) => l.type));

      const done = lines.find((l) => l.type === "done") as
        | { type: "done"; threadId?: string; message?: { content?: string; text?: string; body?: string } }
        | undefined;
      const err = lines.find((l) => l.type === "error") as { type: "error"; message?: string } | undefined;

      expect(Boolean(done) !== Boolean(err)).toBe(true);
      if (done) {
        expect(done.threadId).toMatch(/^[0-9a-f-]{36}$/i);
        const assistantText = done.message?.content ?? done.message?.text ?? done.message?.body;
        expect(typeof assistantText).toBe("string");
        expect((assistantText as string).length).toBeGreaterThan(0);
      } else if (err) {
        expect(typeof err.message).toBe("string");
        expect((err.message as string).length).toBeLessThan(400);
      }
      expect(kinds.has("done") || kinds.has("error")).toBe(true);
    },
  );
});
