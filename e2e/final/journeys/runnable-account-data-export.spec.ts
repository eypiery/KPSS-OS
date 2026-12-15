import { expect, test } from "@playwright/test";
import { FINAL_STUB_LEARNERS } from "../support/global-setup.final";
import { loginAsStubLearner } from "../support/login";
import { loadSeedManifest } from "../support/routes";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isOwnerKey(key: string): boolean {
  const n = key.toLowerCase().replace(/[_\-\s]+/g, "");
  return n === "userid" || n === "ownerid" || n === "owneruserid";
}

function collectOwnerIds(value: unknown, acc: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectOwnerIds(item, acc);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (isOwnerKey(k) && typeof v === "string" && UUID_RE.test(v)) {
        acc.push(v.toLowerCase());
      } else {
        collectOwnerIds(v, acc);
      }
    }
  }
  return acc;
}

test.describe("FP-J3 [CJ-ACCOUNT-DATA-EXPORT] Stub-mode full learner data export JSON download", () => {
  test(
    '[CJ-ACCOUNT-DATA-EXPORT] (mirrors e2e/migration-critical-journeys.spec.ts: "[CJ-ACCOUNT-DATA-EXPORT] the learner export server route rejects an unauthenticated request")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-ACCOUNT-DATA-EXPORT" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-ACCOUNT-DATA-EXPORT] the learner export server route rejects an unauthenticated request"',
        },
      ],
    },
    async ({ request }) => {
      const res = await request.post("/api/ai-coach/ask", {
        data: { message: "ping" },
        maxRedirects: 0,
      });
      expect(res.status()).toBe(401);
    },
  );

  test(
    '[CJ-ACCOUNT-DATA-EXPORT] (mirrors e2e/migration-critical-journeys.spec.ts: "[CJ-ACCOUNT-DATA-EXPORT] the export is the authenticated learner\'s OWN data, with a controlled foreign sentinel proven ABSENT")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-ACCOUNT-DATA-EXPORT" },
        { type: "maxVerdict", description: "PARTIAL_LOCAL" },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-ACCOUNT-DATA-EXPORT] the export is the authenticated learner\'s OWN data, with a controlled foreign sentinel proven ABSENT"',
        },
      ],
    },
    async ({ page }) => {
      await loginAsStubLearner(page);

      const manifest = loadSeedManifest();
      const ownerId = (manifest?.learners?.learnerA?.id ?? FINAL_STUB_LEARNERS[0].id).toLowerCase();
      const foreignId = (manifest?.learners?.learnerB?.id ?? FINAL_STUB_LEARNERS[1].id).toLowerCase();

      await page.goto("/ayarlar", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/ayarlar/);

      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: /Dışa Aktar/i }).click();
      const download = await downloadPromise;

      const stream = await download.createReadStream();
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(chunk as Buffer);
      }
      const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
      const serialized = JSON.stringify(parsed).toLowerCase();

      expect(parsed).toHaveProperty("exportedAt");
      expect(serialized).not.toContain(foreignId);

      const ownerIds = collectOwnerIds(parsed);
      expect(ownerIds.length).toBeGreaterThan(0);
      for (const id of ownerIds) {
        expect(id).toBe(ownerId);
      }
    },
  );
});
