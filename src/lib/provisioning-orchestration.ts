import "server-only";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";

/**
 * @fileoverview PLANNER-CUTOVER-A — onboarding/provisioning orchestration.
 *
 * Replaces the Core `ensureProgramProvisioned` path. This is NOT a distributed
 * transaction: each step is independently idempotent and safe to retry. The
 * PRIMARY call sites (auth callback / confirm) run it synchronously in the same
 * request; the AppLayout RECOVERY call site retries it opportunistically.
 *
 * Effective completion = the user has a canonical program in the Planner service.
 * (The Planner provisioning route also ensures default settings via its Settings
 * seam; we additionally call Settings directly so a settings-only failure still
 * self-heals.)
 */
export async function ensureUserProvisioned(authToken: string): Promise<void> {
  if (!authToken) return;

  const overview = await plannerServiceClient.getProgramOverview(authToken).catch(() => null);
  if ((overview?.totalDays ?? 0) > 0) return;

  await settingsServiceClient.createDefaultSettings(authToken).catch(() => undefined);
  await plannerServiceClient.ensureProgramProvisioned(authToken);
}

/** Lightweight read-only check used to skip the recovery path on the hot render. */
export async function isUserProvisioned(authToken: string): Promise<boolean> {
  if (!authToken) return false;
  const overview = await plannerServiceClient.getProgramOverview(authToken).catch(() => null);
  return (overview?.totalDays ?? 0) > 0;
}
