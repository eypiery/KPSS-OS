import { describe, expect, it } from "vitest";
import { withRlsDb } from "@/db/rls-client";
import { resnapshotDay } from "@/application/daily-metrics";
import { legacyResnapshotInputProvider } from "@/application/legacy-resnapshot-inputs";
import { tryConnect, skipMessage } from "@/db/__tests__/test-db";

describe("resnapshotDay (smoke)", () => {
  it("gerçek DB'ye karşı SQL sözdizimi hatasız çalışır", async () => {
    const sql = await tryConnect();
    if (!sql) {
      skipMessage("resnapshotDay smoke");
      return;
    }
    await sql.end({ timeout: 1 });

    const ownerId = process.env.OWNER_USER_ID!;
    await withRlsDb(ownerId, async (tx) => {
      await resnapshotDay(tx, ownerId, "2026-07-15", legacyResnapshotInputProvider(tx));
    });

    expect(true).toBe(true);
  });
});
