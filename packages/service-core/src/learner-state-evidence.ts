/**
 * @fileoverview W3-N1 — the shared TRANSPORT of `migration.getLegacyLearnerStateEvidence` v1
 * (`GET /v1/internal/{progress|planner|exams}/learner-state-evidence?afterUserId=&limit=`), used identically by the
 * three legacy learner-state owners. Each owner supplies only its own data source (its own SQL over its own tables);
 * authorization, query parsing and page assembly are here so the three routes cannot drift apart.
 *
 * Authorization (before the query string is read and before the source is touched):
 *  - AUTHENTICATION is the accepted M9.5 `requireServiceAuth` (Stage-1 pair credential), with the explicit
 *    `allowLearnerStateEvidenceCaller` opt-in — the ONLY call site that passes it, so the `platform-preparation`
 *    credential unlocks nothing else on the owner (central ceiling in `service-auth.ts`);
 *  - AUTHORIZATION is an exact allowlist of ONE caller, `platform-preparation` (the Spring Preparation baseline
 *    migration). Every other workload — even one holding a valid credential for this owner (`core`, `read-api`, …) —
 *    the Stage-0 universal-secret principal and anything unauthenticated are denied with the SAME message as an invalid
 *    credential (no allowlist / workload existence oracle).
 *
 * The response is evidence, not data: learner ids and dataset labels only (see `@kpss/contracts`
 * `assembleLegacyLearnerStateEvidencePage`, which also refuses a label that is not the owner's).
 */

import {
  LEGACY_LEARNER_STATE_EVIDENCE_MAX_LIMIT,
  LEGACY_LEARNER_STATE_EVIDENCE_PATHS,
  assembleLegacyLearnerStateEvidencePage,
  createBadRequestError,
  createForbiddenError,
  isGetLegacyLearnerStateEvidenceRequest,
  isLegacyLearnerStateEvidenceLimit,
  type GetLegacyLearnerStateEvidenceRequest,
  type GetLegacyLearnerStateEvidenceResponse,
  type LegacyLearnerStateOwner,
} from "@kpss/contracts";
import type { HttpServer, RequestContext } from "./http-server.js";
import { requireServiceAuth, type ServiceAuthPolicy, type ServicePrincipal } from "./service-auth.js";

/** The canonical Stage-1 caller identity of the Spring Preparation baseline migration workload. */
export const LEARNER_STATE_EVIDENCE_CALLER_ID = "platform-preparation";

const ALLOWED_LEARNER_STATE_EVIDENCE_CALLERS: ReadonlySet<string> = new Set([LEARNER_STATE_EVIDENCE_CALLER_ID]);

/** Identical to the `requireServiceAuth` failure message on purpose (no oracle). */
const DENIAL_MESSAGE = "Invalid service authentication credential.";

/** One `(learner, dataset)` evidence fact of the owner, for the first `limit` learners after the cursor. */
export interface LearnerStateEvidenceRow {
  readonly userId: string;
  readonly dataset: string;
}

/**
 * The owner's data source. Contract: return EVERY `(userId, dataset)` pair for exactly the first `limit` distinct
 * learners (PostgreSQL uuid order) strictly after `afterUserId` (all learners when null), read in ONE consistent
 * (REPEATABLE READ READ ONLY) snapshot across the owner's datasets. Labels outside the owner's vocabulary are a bug and
 * fail the request.
 */
export interface LearnerStateEvidenceSource {
  listLearnerStateEvidence(afterUserId: string | null, limit: number): Promise<readonly LearnerStateEvidenceRow[]>;
}

/** Authenticates (with the explicit opt-in) and authorizes the one allowlisted caller. */
export function requireLearnerStateEvidenceCaller(ctx: RequestContext, policy: ServiceAuthPolicy): ServicePrincipal {
  const principal = requireServiceAuth(ctx, policy, { allowLearnerStateEvidenceCaller: true });
  if (!ALLOWED_LEARNER_STATE_EVIDENCE_CALLERS.has(principal.callerId)) {
    throw createForbiddenError(DENIAL_MESSAGE, ctx.requestId);
  }
  return principal;
}

const ALLOWED_QUERY_KEYS = new Set(["afterUserId", "limit"]);

/** Strict query parsing: only `afterUserId` (strict UUID) and `limit` (integer 1–500); anything else is rejected. */
export function parseLearnerStateEvidenceQuery(query: Record<string, string> | undefined): Required<Pick<GetLegacyLearnerStateEvidenceRequest, "limit">> & GetLegacyLearnerStateEvidenceRequest {
  const q = query ?? {};
  for (const key of Object.keys(q)) {
    if (!ALLOWED_QUERY_KEYS.has(key)) throw createBadRequestError("Bilinmeyen sorgu parametresi.");
  }
  const request: GetLegacyLearnerStateEvidenceRequest = {};
  if (q.afterUserId !== undefined) request.afterUserId = q.afterUserId;
  if (q.limit !== undefined) {
    const n = /^\d+$/.test(q.limit) ? Number(q.limit) : Number.NaN;
    if (!isLegacyLearnerStateEvidenceLimit(n)) throw createBadRequestError("limit 1-500 arasında bir tam sayı olmalıdır.");
    request.limit = n;
  }
  if (!isGetLegacyLearnerStateEvidenceRequest(request)) throw createBadRequestError("afterUserId geçerli bir UUID olmalıdır.");
  return { ...request, limit: request.limit ?? LEGACY_LEARNER_STATE_EVIDENCE_MAX_LIMIT };
}

/** Registers the owner's evidence route at its contract path. */
export function registerLearnerStateEvidenceRoute(
  server: HttpServer,
  owner: LegacyLearnerStateOwner,
  source: LearnerStateEvidenceSource,
  policy: ServiceAuthPolicy,
): void {
  server.get(LEGACY_LEARNER_STATE_EVIDENCE_PATHS[owner], async (ctx: RequestContext): Promise<GetLegacyLearnerStateEvidenceResponse> => {
    requireLearnerStateEvidenceCaller(ctx, policy);
    const request = parseLearnerStateEvidenceQuery(ctx.query);
    const rows = await source.listLearnerStateEvidence(request.afterUserId?.toLowerCase() ?? null, request.limit);
    return assembleLegacyLearnerStateEvidencePage(owner, rows, request.limit);
  });
}
