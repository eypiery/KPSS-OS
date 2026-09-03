/**
 * @fileoverview Per-request lineage resolution for the Node BFF (W0-C2 fleet completion).
 *
 * `currentRequestLineage()` derives ONE {@link RequestLineage} for the current
 * inbound BFF request (Server Component / Route Handler / Server Action) from its
 * real headers, memoized per request via React `cache()` so every outbound
 * edge-client hop in that request shares the same `correlation_id` and the same
 * causal parent.
 *
 * Outside a request scope (a cron job, a background task, a unit test) there is
 * no inbound request. W0-X3 MEDIUM-3 hardening: the synthetic fallback is minted
 * OUTSIDE the React `cache()` boundary, so two independent background/cron calls
 * can NEVER share a memoized synthetic root — each gets its own fresh
 * `correlation_id`. Only the request-backed derivation lives inside `cache()`.
 *
 * This is the ONLY place `next/headers` is coupled to the lineage seam; the edge
 * clients call this and stay framework-agnostic otherwise.
 */

import { cache } from "react";
import { deriveRequestLineage, type RequestLineage } from "./request-lineage";

/**
 * Request-scoped lineage derivation ONLY.
 *
 * Inside a real Next request this is memoized by React `cache()` for the lifetime
 * of that request, so every downstream edge-client hop joins the same
 * `correlation_id` and sees this operation as its causal parent.
 *
 * It deliberately does NOT catch the "no request scope" condition: when
 * `next/headers` cannot be imported, or `headers()` throws because there is no
 * ambient request, this REJECTS. Nothing synthetic is ever produced here, so the
 * cache can only ever hold a genuine request-derived lineage.
 */
const requestScopedLineage = cache(async (): Promise<RequestLineage> => {
  // `next/headers` only resolves inside the Next server runtime, and `headers()`
  // throws when called outside request scope — either way this promise rejects
  // and the caller mints a fresh synthetic root instead.
  const { headers } = await import("next/headers");
  return deriveRequestLineage(await headers());
});

/**
 * The lineage for the current BFF operation.
 *
 *   - In a real inbound request  -> one request-derived lineage, memoized so all
 *     outbound hops in that request share the same root `correlation_id`.
 *   - Outside request scope (cron / background / test) -> a fresh, legitimate
 *     synthetic root minted PER CALL. It is never cached or reused across
 *     independent background invocations.
 *
 * Never throws.
 */
export async function currentRequestLineage(): Promise<RequestLineage> {
  try {
    return await requestScopedLineage();
  } catch {
    // No inbound request scope. Mint a fresh synthetic root here, OUTSIDE the
    // React cache boundary — each independent cron/background/test call therefore
    // gets its own distinct `correlation_id`, never a shared memoized one.
    return deriveRequestLineage(undefined);
  }
}
