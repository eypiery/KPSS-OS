/**
 * @fileoverview W3-N2 — the BFF's FLAG-GATED selected-Preparation adapter (MIGRATION_ROADMAP §M13.4 "user-scoped →
 * Preparation compatibility adapter", first step: authenticated user → selected Preparation).
 *
 *   authenticated user (verified Supabase session)  →  GET /v1/internal/preparation/selected  →  that user's Preparation
 *
 * One read of the Spring Preparation owner (`preparation.getSelectedPreparation` v1):
 *  - the request is EXACTLY EMPTY: no query string, no body, no user id. The subject is the end user, proven by forwarding
 *    the user's own access token (`Authorization: Bearer`) next to the BFF workload identity (`core`, its Spring pair
 *    credential) — the owner verifies the token itself; nothing client-controlled selects the answer;
 *  - the answer is accepted ONLY if it is a contract-valid `{ preparation }` AND `preparation.userId` is the session user.
 *    Anything else fails closed (`unavailable`), never a different user's Preparation;
 *  - "no selection" is the owner's TYPED `NO_SELECTED_PREPARATION` (NOT_FOUND) and nothing else. It is returned as its own
 *    result (`none`) — never repaired into the migrated baseline, the first, the newest or any other Preparation. A bare
 *    404 (wrong base URL, route not deployed) is `unavailable`, not `none`;
 *  - `requireSelectedPreparation` turns `none` into the typed `NoSelectedPreparationError`.
 *
 * SCOPE (honest): this resolves the selection only. It does NOT forward a Preparation key to any learner service: every
 * Progress / Planner / Exams call stays user-scoped (the M19/M20 fence); nothing in this module calls a learner service.
 * The selected pointer is UI routing state, not authorization (§SEC17). Its production call site (W3-N7) is
 * `./learner-home-scope.ts`, which binds the dashboard's LearnerHome read model to the resolved Preparation.
 *
 * Flag `SELECTED_PREPARATION_ADAPTER`: only the literal `on` (case-insensitive, trimmed) enables it; unset / anything else
 * is `off`, and `off` makes NO network call and reads no session. Configuration: `SPRING_PLATFORM_BASE_URL` (default
 * `http://127.0.0.1:8080`) and `SPRING_PLATFORM_CORE_SERVICE_SECRET` (the Core → Spring pair credential; server-only).
 * Missing credential with the flag on = `unavailable` (no anonymous call is ever made).
 */

import "server-only";

import {
  HEADER_REQUEST_ID,
  isGetSelectedPreparationResponse,
  selectedPreparationFailureOf,
  type generated,
} from "@kpss/contracts";
import { createCoreServiceAuthHeaders } from "@/lib/api-edge/service-credentials";

/** The ONE place the owner route is spelled. */
export const SELECTED_PREPARATION_ROUTE = "/v1/internal/preparation/selected" as const;

export const SELECTED_PREPARATION_FLAG = "SELECTED_PREPARATION_ADAPTER" as const;

export type SelectedPreparationUnavailableReason =
  | "not_configured" // flag on, credential missing
  | "transport" // network error / timeout
  | "auth_refused" // 401 / 403 from the owner (credential / token / allowlist problem)
  | "untyped_not_found" // a 404 without the owner's typed code
  | "unexpected_status"
  | "invalid_response" // not JSON / not the contract's response
  | "user_mismatch"; // a valid Preparation of a DIFFERENT user — fail closed

export type SelectedPreparationResult =
  | { readonly kind: "disabled" }
  | { readonly kind: "unauthenticated" }
  | { readonly kind: "resolved"; readonly preparation: generated.Preparation }
  | { readonly kind: "none" }
  | { readonly kind: "unavailable"; readonly reason: SelectedPreparationUnavailableReason };

/** The typed "the user has no selected Preparation" failure — never a fallback to another Preparation. */
export class NoSelectedPreparationError extends Error {
  readonly code = "NO_SELECTED_PREPARATION" as const;
  constructor() {
    super("The authenticated user has no selected Preparation.");
    this.name = "NoSelectedPreparationError";
  }
}

/** Any other reason the selection could not be resolved (disabled, unauthenticated or unavailable). */
export class SelectedPreparationUnavailableError extends Error {
  constructor(readonly result: Exclude<SelectedPreparationResult, { kind: "resolved" } | { kind: "none" }>) {
    super(`Selected Preparation could not be resolved (${result.kind}).`);
    this.name = "SelectedPreparationUnavailableError";
  }
}

export interface SelectedPreparationDeps {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly fetch: typeof fetch;
  /** The verified session user (never a client-supplied id). */
  readonly currentUser: () => Promise<{ readonly id: string } | null>;
  /** The session user's own access token, forwarded so the owner verifies the subject itself. */
  readonly userToken: () => Promise<string | null>;
  readonly timeoutMs?: number;
}

export function isSelectedPreparationAdapterEnabled(env: Readonly<Record<string, string | undefined>>): boolean {
  return (env[SELECTED_PREPARATION_FLAG] ?? "").trim().toLowerCase() === "on";
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return (await res.json()) as unknown;
  } catch {
    return undefined;
  }
}

export function createSelectedPreparationAdapter(deps: SelectedPreparationDeps) {
  const timeoutMs = deps.timeoutMs ?? 3000;

  async function resolve(): Promise<SelectedPreparationResult> {
    if (!isSelectedPreparationAdapterEnabled(deps.env)) return { kind: "disabled" };
    const user = await deps.currentUser();
    const token = user ? await deps.userToken() : null;
    if (!user || !token) return { kind: "unauthenticated" };
    const credential = deps.env.SPRING_PLATFORM_CORE_SERVICE_SECRET;
    if (!credential) return { kind: "unavailable", reason: "not_configured" };

    const baseUrl = (deps.env.SPRING_PLATFORM_BASE_URL ?? "http://127.0.0.1:8080").replace(/\/$/, "");
    const headers: Record<string, string> = {
      Accept: "application/json",
      [HEADER_REQUEST_ID]: `next-selected-preparation-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
    Object.assign(headers, createCoreServiceAuthHeaders(credential, headers));
    headers.authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      // exactly-empty request: no query string, no body
      res = await deps.fetch(`${baseUrl}${SELECTED_PREPARATION_ROUTE}`, { method: "GET", headers, signal: controller.signal, cache: "no-store" });
    } catch {
      return { kind: "unavailable", reason: "transport" };
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 200) {
      const body = await readJson(res);
      if (!isGetSelectedPreparationResponse(body)) return { kind: "unavailable", reason: "invalid_response" };
      if (body.preparation.userId.toLowerCase() !== user.id.toLowerCase()) return { kind: "unavailable", reason: "user_mismatch" };
      return { kind: "resolved", preparation: body.preparation };
    }
    const body = await readJson(res);
    if (res.status === 404) {
      return selectedPreparationFailureOf(body) === "NO_SELECTED_PREPARATION" ? { kind: "none" } : { kind: "unavailable", reason: "untyped_not_found" };
    }
    if (res.status === 401 || res.status === 403) return { kind: "unavailable", reason: "auth_refused" };
    return { kind: "unavailable", reason: "unexpected_status" };
  }

  /** The selected Preparation, or a typed error: `NoSelectedPreparationError` for `none`, never a fallback. */
  async function require(): Promise<generated.Preparation> {
    const result = await resolve();
    if (result.kind === "resolved") return result.preparation;
    if (result.kind === "none") throw new NoSelectedPreparationError();
    throw new SelectedPreparationUnavailableError(result);
  }

  return { resolve, require };
}

/** The process-wide adapter: the verified Supabase session and the live environment, read per call. */
const defaultAdapter = createSelectedPreparationAdapter({
  get env() {
    return process.env;
  },
  fetch: (input, init) => fetch(input, init),
  currentUser: async () => (await import("@/lib/supabase/server")).getAuthenticatedUser(),
  userToken: async () => (await import("@/lib/supabase/server")).getAuthenticatedUserToken(),
});

export const resolveSelectedPreparation = (): Promise<SelectedPreparationResult> => defaultAdapter.resolve();
export const requireSelectedPreparation = (): Promise<generated.Preparation> => defaultAdapter.require();
