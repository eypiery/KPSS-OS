import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { insights } from "@/db/schema";
import { archiveInsightCore, markInsightReadCore } from "@/application/insights";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** Bölüm 22 yaşam döngüsü: aktif→okundu, herhangi bir durumdan→arsiv. */
let userId: string;
let dbAvailable = false;
let insightId: string;

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  userId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(userId).catch(() => {});
});

beforeEach(async () => {
  if (!dbAvailable) return;

  const [row] = await db
    .insert(insights)
    .values({
      userId,
      type: "zayif_konu",
      severity: "uyari",
      title: "Test içgörü",
      body: "Test gövde",
      status: "aktif",
      ruleKey: "R1",
      dedupeKey: `R1:test:${randomUUID()}`,
    })
    .returning({ id: insights.id });
  insightId = row.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(insights).where(eq(insights.userId, userId));
});

describe("markInsightReadCore", () => {
  it("aktif→okundu geçişini yapar", async () => {
    if (!dbAvailable) {
      skipMessage("markInsightReadCore");
      return;
    }

    await withRlsDb(userId, (tx) => markInsightReadCore(tx, userId, insightId));

    const [row] = await db.select({ status: insights.status }).from(insights).where(eq(insights.id, insightId));
    expect(row.status).toBe("okundu");
  });

  it("başka kullanıcının içgörüsünde çalışmaz", async () => {
    if (!dbAvailable) {
      skipMessage("markInsightReadCore — RLS izolasyonu");
      return;
    }

    const otherUserId = randomUUID();
    await expect(withRlsDb(otherUserId, (tx) => markInsightReadCore(tx, otherUserId, insightId))).rejects.toThrow();

    const [row] = await db.select({ status: insights.status }).from(insights).where(eq(insights.id, insightId));
    expect(row.status).toBe("aktif");
  });
});

describe("archiveInsightCore", () => {
  it("herhangi bir durumdan arsiv'e geçirir", async () => {
    if (!dbAvailable) {
      skipMessage("archiveInsightCore");
      return;
    }

    await withRlsDb(userId, (tx) => archiveInsightCore(tx, userId, insightId));

    const [row] = await db.select({ status: insights.status }).from(insights).where(eq(insights.id, insightId));
    expect(row.status).toBe("arsiv");
  });
});
