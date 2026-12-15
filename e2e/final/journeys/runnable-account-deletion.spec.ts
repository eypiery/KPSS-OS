import { test } from "@playwright/test";

test.describe("FP-J3 [CJ-ACCOUNT-DELETION] Permanent user account deletion flow (BLOCKED under stub)", () => {
  test(
    '[CJ-ACCOUNT-DELETION] (mirrors e2e/migration-critical-journeys.spec.ts: "[CJ-ACCOUNT-DELETION] the deletion path terminates the run-owned DISPOSABLE identity (never the shared E2E account)")',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-ACCOUNT-DELETION" },
        { type: "maxVerdict", description: "BLOCKED" },
        { type: "stubDisposition", description: "BLOCKED" },
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-ACCOUNT-DELETION] the deletion path terminates the run-owned DISPOSABLE identity (never the shared E2E account)"',
        },
        {
          type: "blockerReason",
          description:
            "BLOCKED under LOCAL_IDENTITY_STUB (D-FP-1 Rule 3 & §4 FP-J3): deleteAccountCore invokes real Supabase GoTrue admin.deleteUser(userId) and relies on hosted auth.users cascade. Requires OA-1 hosted Supabase TEST project; never faked as PASS under stub.",
        },
      ],
    },
    async () => {
      test.fixme(
        true,
        "BLOCKED under LOCAL_IDENTITY_STUB: permanent account deletion requires real GoTrue admin.deleteUser and auth cascade (OA-1 hosted Supabase TEST project).",
      );
    },
  );
});
