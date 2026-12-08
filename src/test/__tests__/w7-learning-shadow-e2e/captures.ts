/**
 * W7-X — the HISTORICAL SNAPSHOT captures A / B / C (WAVE7_EXECUTION_BRIEF §1 C27, §4 W7-X): for every seeded learner,
 * the responses of exactly three routes, each over real HTTP against the running owner:
 *
 *  - migrated baseline (`ROUTE.baseline`) — Spring `GET /v1/internal/preparation/migrated-baseline?userId=` (caller `read-api`);
 *  - selected (`ROUTE.selected`)        — Spring `GET /v1/internal/preparation/selected` (caller `core` + the learner's own
 *                                       delegated token, an exactly-empty request);
 *  - learner-home (`ROUTE.home`)        — read-api `GET /v1/internal/learner-home?userId=` (caller `core`).
 *
 * Bodies are normalised with W7-B's documented normalization list (`services/progress-api/src/__tests__/support/
 * legacy-read-capture.ts` GOLDEN_NORMALIZATION_LIST), the parts that can occur in these three responses: timestamps
 * (an ISO-8601 date-time string becomes `<timestamp>`), causal tokens (a top-level `causal` value becomes `<causal>`),
 * `error.timestamp` / `error.requestId`. No generated id occurs in them (the Preparation ids are the owner's
 * deterministic baseline ids, kept). The digest is the sha256 of the canonical JSON (sorted keys) of `{status, body}`.
 */

import { createHash } from "node:crypto";
import { LEARNER_HOME_ROUTE, PREPARATION_ROUTES, SNAPSHOT_ROUTES, type SnapshotRoute } from "../../../../scripts/w7/collect-evidence";

/** The route keys are W7-G's report contract (`scripts/w7/collect-evidence.ts` SNAPSHOT_ROUTES), never restated here. */
export const SNAPSHOT_ROUTE_KEYS: readonly SnapshotRoute[] = SNAPSHOT_ROUTES;
export type SnapshotRouteKey = SnapshotRoute;

function routeKeys(): { baseline: SnapshotRoute; selected: SnapshotRoute; home: SnapshotRoute } {
  const selected = PREPARATION_ROUTES.filter((r) => r.includes("selected"));
  const baseline = PREPARATION_ROUTES.filter((r) => !r.includes("selected"));
  if (SNAPSHOT_ROUTES.length !== 3 || selected.length !== 1 || baseline.length !== 1 || !SNAPSHOT_ROUTES.includes(LEARNER_HOME_ROUTE)) {
    throw new Error("W7-G's snapshot route contract is not the three routes of §4 W7-X (migrated baseline, selected, learner-home)");
  }
  return { baseline: baseline[0]!, selected: selected[0]!, home: LEARNER_HOME_ROUTE };
}
/** Contract key of each captured route. */
export const ROUTE = routeKeys();

export const MIGRATED_BASELINE_PATH = "/v1/internal/preparation/migrated-baseline";
export const SELECTED_PATH = "/v1/internal/preparation/selected";
export const LEARNER_HOME_PATH = "/v1/internal/learner-home";

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?$/;

/** The W7-B normalization applied to one captured body. */
export function normalizeBody(body: unknown): unknown {
  const walk = (value: unknown, key: string | null, parentKey: string | null, depth: number): unknown => {
    if (typeof value === "string") {
      if (parentKey === "error" && key === "timestamp") return "<error-timestamp>";
      if (parentKey === "error" && key === "requestId") return "<error-request-id>";
      return ISO_DATE_TIME.test(value) ? "<timestamp>" : value;
    }
    if (Array.isArray(value)) return value.map((v) => walk(v, null, key, depth + 1));
    if (value !== null && typeof value === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (depth === 0 && k === "causal") out[k] = "<causal>";
        else out[k] = walk(v, k, key, depth + 1);
      }
      return out;
    }
    return value;
  };
  return walk(body, null, null, 0);
}

/** Canonical JSON (object keys sorted, recursively). */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export interface CapturedResponse {
  readonly status: number;
  readonly body: unknown;
  readonly sha256: string;
}

/** One capture: `userId → route → response`. */
export type Capture = Record<string, Record<SnapshotRouteKey, CapturedResponse>>;

export interface CaptureEndpoints {
  readonly springBaseUrl: string;
  readonly readApiBaseUrl: string;
  readonly readApiToSpringCredential: string;
  readonly coreToSpringCredential: string;
  readonly coreToReadApiCredential: string;
  /** The learner's delegated JWT for the selected route (minted by the Spring test JWKS). */
  readonly tokenFor: (userId: string) => Promise<string>;
}

async function fetchJson(url: string, headers: Record<string, string>): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, { headers });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = text === "" ? null : JSON.parse(text);
  } catch {
    // a non-JSON body is captured as text
  }
  return { status: res.status, body };
}

function captured(r: { status: number; body: unknown }): CapturedResponse {
  const body = normalizeBody(r.body);
  return { status: r.status, body, sha256: createHash("sha256").update(canonicalJson({ status: r.status, body }), "utf8").digest("hex") };
}

/** Captures the three routes for every learner, sequentially (no concurrent owner load). */
export async function capture(learners: readonly string[], e: CaptureEndpoints): Promise<Capture> {
  const out: Capture = {};
  for (const user of learners) {
    const q = `?userId=${encodeURIComponent(user)}`;
    const baseline = await fetchJson(`${e.springBaseUrl}${MIGRATED_BASELINE_PATH}${q}`, {
      "x-service-caller": "read-api",
      "x-service-auth": e.readApiToSpringCredential,
    });
    const selected = await fetchJson(`${e.springBaseUrl}${SELECTED_PATH}`, {
      "x-service-caller": "core",
      "x-service-auth": e.coreToSpringCredential,
      authorization: `Bearer ${await e.tokenFor(user)}`,
    });
    const home = await fetchJson(`${e.readApiBaseUrl}${LEARNER_HOME_PATH}${q}`, {
      "x-service-caller": "core",
      "x-service-auth": e.coreToReadApiCredential,
    });
    out[user] = { [ROUTE.baseline]: captured(baseline), [ROUTE.selected]: captured(selected), [ROUTE.home]: captured(home) } as Record<SnapshotRouteKey, CapturedResponse>;
  }
  return out;
}

/** `userId → route → sha256` (what the W7-X report carries; W7-G compares the digests itself). */
export function digests(c: Capture): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const [user, routes] of Object.entries(c)) {
    out[user] = {};
    for (const key of SNAPSHOT_ROUTE_KEYS) out[user][key] = routes[key].sha256;
  }
  return out;
}
