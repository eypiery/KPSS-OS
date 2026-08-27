/**
 * @fileoverview PLANNER-CUTOVER-CLOSE-A — harness + HTTP-path smoke.
 *
 * Runs in the normal (non-Supabase) suite: proves the live-service harness wires
 * the production `plannerServiceClient` singleton to an in-process planner-api
 * over a real dedicated Planner DB, and that the post-cutover nightly discovery
 * / carryover / seal path executes end-to-end over HTTP.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPendingWorkItems, PER_USER_CATCHUP_LIMIT } from "@/application/cron";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { startCronHarness, type CronHarness } from "./cron-integration-harness";

const USER = "cccc0000-0000-4000-8000-0000000c1011";

describe("PLANNER-CUTOVER-CLOSE-A: cron HTTP path (harness smoke)", () => {
  let h: CronHarness;

  beforeAll(async () => {
    h = await startCronHarness();
    await h.clearPlannerUser(USER);
    // two overdue, unsealed days + one carry-eligible pending task on day 1
    await h.seedPlannerProgram(USER, [
      { date: "2020-01-01", dayNumber: 1, tasks: [{ type: "tekrar", title: "Dünden kalan" }] },
      { date: "2020-01-02", dayNumber: 2 },
    ]);
  });

  afterAll(async () => {
    await h.clearPlannerUser(USER);
    await h.close();
  });

  it("getPendingWorkItems reads the Planner service (fair per-user window)", async () => {
    const items = await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 50);
    const mine = items.filter((i) => i.userId === USER).map((i) => i.closingDate).sort();
    expect(mine).toEqual(["2020-01-01", "2020-01-02"]);
  });

  it("carryover + seal round-trip through the Planner service (the cron steps' Planner half)", async () => {
    // stepCarryOver / stepSealDay in cron.ts are exactly these calls.
    const carry = await plannerServiceClient.systemCarryover(USER, "2020-01-01");
    expect(carry.carriedCount).toBe(1);
    const seal1 = await plannerServiceClient.systemSeal(USER, "2020-01-01");
    expect(seal1.sealed).toBe(true);
    await plannerServiceClient.systemSeal(USER, "2020-01-02");

    const overview = await plannerServiceClient.systemGetProgramOverview(USER);
    expect(overview.days.find((d) => d.date === "2020-01-01")!.closedAt).not.toBeNull();
    expect(overview.days.find((d) => d.date === "2020-01-02")!.closedAt).not.toBeNull();

    // idempotent: sealed days drop out of the backlog
    const again = (await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 50)).filter((i) => i.userId === USER);
    expect(again).toHaveLength(0);
    // re-seal is a no-op
    expect((await plannerServiceClient.systemSeal(USER, "2020-01-01")).sealed).toBe(false);
  });
});
