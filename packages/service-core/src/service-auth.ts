/**
 * @fileoverview Stage-1 workload-authentication seam for internal requests.
 *
 * Stage 1 authenticates an explicit caller ID with a credential unique to the
 * directed caller -> callee pair. When a caller registry is configured, the
 * legacy shared-secret path is disabled completely. The legacy mode remains a
 * temporary Stage-0 compatibility path only when no Stage-1 registry exists.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { createForbiddenError } from "@kpss/contracts";
import type { RequestContext } from "./http-server.js";

export const SERVICE_AUTH_HEADER = "x-service-auth";
export const SERVICE_CALLER_HEADER = "x-service-caller";

/** Implementation-safety bound for a machine-readable caller identifier. */
export const SERVICE_CALLER_ID_MAX_LENGTH = 64;

const SERVICE_CALLER_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const PROTOTYPE_SHAPED_CALLER_IDS = new Set(["__proto__", "constructor", "prototype"]);
const UNKNOWN_CALLER_COMPARISON_VALUE = "kpss-stage1-unknown-caller-comparison";

export interface ServiceCredentialRegistry {
  readonly [callerId: string]: string;
}

export interface ServicePrincipal {
  readonly type: "service";
  readonly callerId: string;
}

export interface ServiceCallerCredential {
  readonly callerId: string;
  readonly credential: string | undefined;
}

export type ServiceAuthPolicy =
  | Readonly<{
      mode: "stage1";
      callerCredentials: ServiceCredentialRegistry;
      configName: string;
    }>
  | Readonly<{
      mode: "stage0-legacy";
      legacySecret: string;
    }>
  | Readonly<{
      mode: "unavailable";
    }>;

export interface CreateServiceAuthPolicyOptions {
  /** Presence selects strict Stage-1 mode, including when the value is invalid. */
  registryJson: string | undefined;
  /** Stage-0 compatibility only; ignored whenever registryJson is present. */
  legacySecret: string | undefined;
  configName: string;
}

function invalidRegistry(configName: string): Error {
  return new Error(`${configName} is malformed; service authentication is unavailable.`);
}

function skipWhitespace(input: string, start: number): number {
  let index = start;
  while (index < input.length && /\s/.test(input[index])) index += 1;
  return index;
}

/** Parse one JSON string token without ever including its value in an error. */
function parseJsonStringToken(
  input: string,
  start: number,
  configName: string,
): { value: string; next: number } {
  if (input[start] !== '"') throw invalidRegistry(configName);

  let index = start + 1;
  while (index < input.length) {
    const character = input[index];
    if (character === "\\") {
      index += 2;
      continue;
    }
    if (character === '"') {
      const token = input.slice(start, index + 1);
      try {
        const value = JSON.parse(token) as unknown;
        if (typeof value !== "string") throw invalidRegistry(configName);
        return { value, next: index + 1 };
      } catch {
        throw invalidRegistry(configName);
      }
    }
    index += 1;
  }

  throw invalidRegistry(configName);
}

export function isValidServiceCallerId(callerId: string): boolean {
  return (
    callerId.length <= SERVICE_CALLER_ID_MAX_LENGTH &&
    SERVICE_CALLER_ID_RE.test(callerId) &&
    !PROTOTYPE_SHAPED_CALLER_IDS.has(callerId)
  );
}

/**
 * Parses the deliberately narrow Stage-1 registry format: a flat JSON object
 * whose keys are caller IDs and whose values are pair credentials. A dedicated
 * parser is used so duplicate JSON keys cannot be silently collapsed.
 */
export function parseServiceCredentialRegistry(
  registryJson: string,
  configName: string,
): ServiceCredentialRegistry {
  let index = skipWhitespace(registryJson, 0);
  if (registryJson[index] !== "{") throw invalidRegistry(configName);
  index = skipWhitespace(registryJson, index + 1);

  const registry = Object.create(null) as Record<string, string>;
  const callerIds = new Set<string>();
  const credentials = new Set<string>();

  while (index < registryJson.length && registryJson[index] !== "}") {
    const callerToken = parseJsonStringToken(registryJson, index, configName);
    const callerId = callerToken.value;
    if (!isValidServiceCallerId(callerId) || callerIds.has(callerId)) {
      throw invalidRegistry(configName);
    }
    callerIds.add(callerId);

    index = skipWhitespace(registryJson, callerToken.next);
    if (registryJson[index] !== ":") throw invalidRegistry(configName);
    index = skipWhitespace(registryJson, index + 1);

    const credentialToken = parseJsonStringToken(registryJson, index, configName);
    const credential = credentialToken.value;
    if (
      credential.trim().length === 0 ||
      credential.length > 4096 ||
      /[\u0000-\u001f\u007f]/.test(credential) ||
      credential.includes(",") ||
      credentials.has(credential)
    ) {
      throw invalidRegistry(configName);
    }
    credentials.add(credential);
    registry[callerId] = credential;

    index = skipWhitespace(registryJson, credentialToken.next);
    if (registryJson[index] === ",") {
      index = skipWhitespace(registryJson, index + 1);
      if (registryJson[index] === "}") throw invalidRegistry(configName);
      continue;
    }
    if (registryJson[index] !== "}") throw invalidRegistry(configName);
  }

  if (registryJson[index] !== "}" || callerIds.size === 0) {
    throw invalidRegistry(configName);
  }
  index = skipWhitespace(registryJson, index + 1);
  if (index !== registryJson.length) throw invalidRegistry(configName);

  return Object.freeze(registry);
}

/**
 * Exact precedence: configured registry -> strict Stage 1; otherwise configured
 * legacy secret -> Stage-0 compatibility; otherwise fail-closed unavailable.
 */
export function createServiceAuthPolicy(
  options: CreateServiceAuthPolicyOptions,
): ServiceAuthPolicy {
  if (options.registryJson !== undefined) {
    return Object.freeze({
      mode: "stage1" as const,
      callerCredentials: parseServiceCredentialRegistry(options.registryJson, options.configName),
      configName: options.configName,
    });
  }

  if (options.legacySecret && options.legacySecret.trim().length > 0) {
    return Object.freeze({
      mode: "stage0-legacy" as const,
      legacySecret: options.legacySecret,
    });
  }

  return Object.freeze({ mode: "unavailable" as const });
}

export function safeCompareSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const providedDigest = createHash("sha256").update(provided).digest();
  const expectedDigest = createHash("sha256").update(expected).digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

function extractSingleHeader(
  ctx: RequestContext,
  headerName: string,
): string | undefined {
  const header = ctx.req.headers[headerName];
  if (typeof header !== "string" || header.length === 0) return undefined;
  return header;
}

/** Stage-0 compatibility extractor. Strict Stage 1 never calls this function. */
export function extractServiceSecret(ctx: RequestContext): string | undefined {
  const serviceHeader = extractSingleHeader(ctx, SERVICE_AUTH_HEADER);
  if (serviceHeader !== undefined) return serviceHeader.trim() || undefined;

  const authorization = extractSingleHeader(ctx, "authorization");
  if (authorization && /^Bearer\s+/i.test(authorization)) {
    return authorization.replace(/^Bearer\s+/i, "").trim() || undefined;
  }
  return undefined;
}

function authenticateStage1(
  ctx: RequestContext,
  policy: Extract<ServiceAuthPolicy, { mode: "stage1" }>,
): ServicePrincipal | false {
  const callerId = extractSingleHeader(ctx, SERVICE_CALLER_HEADER);
  const providedCredential = extractSingleHeader(ctx, SERVICE_AUTH_HEADER);
  if (!callerId || !isValidServiceCallerId(callerId) || !providedCredential) return false;

  const expectedCredential = policy.callerCredentials[callerId];
  const credentialMatches = safeCompareSecret(
    providedCredential,
    expectedCredential ?? UNKNOWN_CALLER_COMPARISON_VALUE,
  );
  if (!expectedCredential || !credentialMatches) return false;

  return Object.freeze({ type: "service" as const, callerId });
}

/**
 * W4-N D10 - projection workloads whose ONLY legitimate access to an owner is
 * that owner's projection SNAPSHOT route(s). They hold an owner pair credential
 * solely so those snapshot routes can authenticate them; that credential must
 * not unlock any other internal route of the owner (SEC10 permission ceiling,
 * SEC12 confused deputy). Exact caller ids only: no prefix, no pattern, and
 * owner-controlled code rather than configuration, so a deployment cannot widen
 * or narrow it silently.
 */
export const PROJECTION_READ_ONLY_CALLER_IDS: readonly string[] = Object.freeze(["read-api"]);

/** True when `callerId` is a projection-read-only workload (exact match). */
export function isProjectionReadOnlyCaller(callerId: string): boolean {
  return PROJECTION_READ_ONLY_CALLER_IDS.indexOf(callerId) !== -1;
}

/**
 * W3-N1 - workloads whose ONLY legitimate access to a legacy learner-state owner
 * (progress / planner / exams) is that owner's learner-state EVIDENCE route
 * (`migration.getLegacyLearnerStateEvidence`): the Spring Preparation baseline
 * migration. They hold an owner pair credential solely for that route; the same
 * credential must not unlock any other internal route of the owner (SEC10
 * permission ceiling, SEC12 confused deputy). Exact caller ids, owner-controlled
 * code, same rules as the projection-read-only ceiling above.
 */
export const LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS: readonly string[] = Object.freeze(["platform-preparation"]);

/** True when `callerId` is a learner-state-evidence-only workload (exact match). */
export function isLearnerStateEvidenceOnlyCaller(callerId: string): boolean {
  return LEARNER_STATE_EVIDENCE_ONLY_CALLER_IDS.indexOf(callerId) !== -1;
}

/**
 * W7-B - workloads whose ONLY legitimate access to the Progress owner is the
 * LEARNING BASELINE route (`progress.get-learning-baseline` v1): the Spring
 * Learning backfill and parity (`platform-learning`). They hold a Progress pair
 * credential solely for that route; the same credential must not unlock any
 * other internal route of the owner (SEC10 permission ceiling, SEC12 confused
 * deputy). Exact caller ids, owner-controlled code, same rules as the two
 * ceilings above.
 */
export const LEARNING_BASELINE_ONLY_CALLER_IDS: readonly string[] = Object.freeze(["platform-learning"]);

/** True when `callerId` is a learning-baseline-only workload (exact match). */
export function isLearningBaselineOnlyCaller(callerId: string): boolean {
  return LEARNING_BASELINE_ONLY_CALLER_IDS.indexOf(callerId) !== -1;
}

/**
 * W8-B - workloads whose ONLY legitimate access to the Planner owner is the
 * PLANNER BASELINE route (`planner.get-planner-baseline` v1): the Spring
 * Planner backfill and parity (`platform-planner`). They hold a Planner pair
 * credential solely for that route; the same credential must not unlock any
 * other internal route of the owner (SEC10 permission ceiling, SEC12 confused
 * deputy). Exact caller ids, owner-controlled code, same rules as the three
 * ceilings above.
 */
export const PLANNER_BASELINE_ONLY_CALLER_IDS: readonly string[] = Object.freeze(["platform-planner"]);

/** True when `callerId` is a planner-baseline-only workload (exact match). */
export function isPlannerBaselineOnlyCaller(callerId: string): boolean {
  return PLANNER_BASELINE_ONLY_CALLER_IDS.indexOf(callerId) !== -1;
}

/**
 * W9-B - workloads whose ONLY legitimate access to the Exams owner is the
 * HISTORICAL RESULTS BASELINE route (`assessment.get-historical-results-baseline`
 * v1): the Spring Assessment backfill and parity (`platform-assessment`). They
 * hold an Exams pair credential solely for that route; the same credential must
 * not unlock any other internal route of the owner (SEC10 permission ceiling,
 * SEC12 confused deputy). Exact caller ids, owner-controlled code, same rules as
 * the four ceilings above.
 */
export const ASSESSMENT_BASELINE_ONLY_CALLER_IDS: readonly string[] = Object.freeze(["platform-assessment"]);

/** True when `callerId` is an assessment-baseline-only workload (exact match). */
export function isAssessmentBaselineOnlyCaller(callerId: string): boolean {
  return ASSESSMENT_BASELINE_ONLY_CALLER_IDS.indexOf(callerId) !== -1;
}

/**
 * W10-H - workloads whose ONLY legitimate access to an owner or read-api is its
 * explicit AI context-read route(s) (`ai-api`). They hold pair credentials solely
 * for those opted-in endpoints; the same credential must not unlock any mutating
 * or non-allowlisted route (SEC10 permission ceiling, SEC12 confused deputy).
 * Exact caller ids, owner-controlled code, same rules as the five ceilings above.
 */
export const AI_PLATFORM_READ_ONLY_CALLER_IDS: readonly string[] = Object.freeze(["ai-api"]);

/** True when `callerId` is an AI-platform-read-only workload (exact match). */
export function isAiPlatformReadOnlyCaller(callerId: string): boolean {
  return AI_PLATFORM_READ_ONLY_CALLER_IDS.indexOf(callerId) !== -1;
}

export interface ServiceAuthOptions {
  /**
   * Explicit, per-call-site opt-in that lets a projection-read-only caller
   * authenticate. Only an owner's projection snapshot caller policy may pass it;
   * every other call site leaves it unset and such callers are denied exactly as
   * an invalid credential is. Only the literal `true` opts in.
   */
  readonly allowProjectionReadCaller?: boolean;
  /**
   * W3-N1 - explicit, per-call-site opt-in that lets a learner-state-evidence-only
   * caller authenticate. Only an owner's learner-state evidence caller policy may
   * pass it. Only the literal `true` opts in.
   */
  readonly allowLearnerStateEvidenceCaller?: boolean;
  /**
   * W7-B - explicit, per-call-site opt-in that lets a learning-baseline-only
   * caller authenticate. Only the Progress learning-baseline caller policy may
   * pass it. Only the literal `true` opts in.
   */
  readonly allowLearningBaselineCaller?: boolean;
  /**
   * W8-B - explicit, per-call-site opt-in that lets a planner-baseline-only
   * caller authenticate. Only the Planner planner-baseline caller policy may
   * pass it. Only the literal `true` opts in.
   */
  readonly allowPlannerBaselineCaller?: boolean;
  /**
   * W9-B - explicit, per-call-site opt-in that lets an assessment-baseline-only
   * caller authenticate. Only the Exams historical-results-baseline caller
   * policy may pass it. Only the literal `true` opts in.
   */
  readonly allowAssessmentBaselineCaller?: boolean;
  /**
   * W10-H - explicit, per-call-site opt-in that lets an AI-platform-read-only
   * caller (`ai-api`) authenticate. Only an owner's opted-in AI context route
   * or read-api's AI learner-context route may pass it. Only the literal `true` opts in.
   */
  readonly allowAiPlatformReadCaller?: boolean;
}

function authenticateWorkload(
  ctx: RequestContext,
  policy: ServiceAuthPolicy,
): ServicePrincipal | false {
  if (policy.mode === "stage1") return authenticateStage1(ctx, policy);
  if (policy.mode === "unavailable") return false;

  const providedCredential = extractServiceSecret(ctx);
  if (!providedCredential || !safeCompareSecret(providedCredential, policy.legacySecret)) return false;
  return Object.freeze({ type: "service" as const, callerId: "stage0-legacy" });
}

/**
 * Authenticates the workload and applies the central projection-read-only
 * ceiling: a projection-read-only principal is reported as NOT authenticated
 * unless the call site opted in. The decision uses the principal authentication
 * returned, never the raw caller header (Stage 0 never yields such a principal).
 */
export function authenticateServiceCaller(
  ctx: RequestContext,
  policy: ServiceAuthPolicy,
  options: ServiceAuthOptions = {},
): ServicePrincipal | false {
  const principal = authenticateWorkload(ctx, policy);
  if (!principal) return false;
  if (isProjectionReadOnlyCaller(principal.callerId) && options.allowProjectionReadCaller !== true) {
    return false;
  }
  if (isLearnerStateEvidenceOnlyCaller(principal.callerId) && options.allowLearnerStateEvidenceCaller !== true) {
    return false;
  }
  if (isLearningBaselineOnlyCaller(principal.callerId) && options.allowLearningBaselineCaller !== true) {
    return false;
  }
  if (isPlannerBaselineOnlyCaller(principal.callerId) && options.allowPlannerBaselineCaller !== true) {
    return false;
  }
  if (isAssessmentBaselineOnlyCaller(principal.callerId) && options.allowAssessmentBaselineCaller !== true) {
    return false;
  }
  if (isAiPlatformReadOnlyCaller(principal.callerId) && options.allowAiPlatformReadCaller !== true) {
    return false;
  }
  return principal;
}

/**
 * Fail-closed workload guard. Error text intentionally does not distinguish an
 * unknown caller, a wrong credential or a projection-read-only caller outside
 * its snapshot opt-in, and never contains credential values.
 */
export function requireServiceAuth(
  ctx: RequestContext,
  policy: ServiceAuthPolicy,
  options: ServiceAuthOptions = {},
): ServicePrincipal {
  if (policy.mode === "unavailable") {
    throw createForbiddenError(
      "Internal endpoint is not configured for service authentication.",
      ctx.requestId,
    );
  }

  const principal = authenticateServiceCaller(ctx, policy, options);
  if (!principal) {
    throw createForbiddenError("Invalid service authentication credential.", ctx.requestId);
  }
  return principal;
}

/**
 * For mixed user-JWT OR workload-auth routes. Returns the principal on success.
 * A projection-read-only caller is never accepted here unless opted in, so it
 * falls through to the route's user-auth path like an invalid credential.
 */
export function hasValidServiceAuth(
  ctx: RequestContext,
  policy: ServiceAuthPolicy,
  options: ServiceAuthOptions = {},
): ServicePrincipal | false {
  return authenticateServiceCaller(ctx, policy, options);
}

/**
 * Creates protected workload-auth headers from server-only runtime config.
 * Protected headers are assigned after generic headers, so a caller cannot
 * override the configured identity or credential through request options.
 */
export function createServiceAuthHeaders(
  caller: ServiceCallerCredential,
  headers: Readonly<Record<string, string>> = {},
): Record<string, string> {
  if (!isValidServiceCallerId(caller.callerId)) {
    throw new Error("Service caller identity is invalid.");
  }
  if (!caller.credential || caller.credential.length === 0) {
    throw new Error("Service pair credential is not configured.");
  }

  const protectedHeadersRemoved = Object.fromEntries(
    Object.entries(headers).filter(([name]) => {
      const normalizedName = name.toLowerCase();
      return normalizedName !== SERVICE_CALLER_HEADER && normalizedName !== SERVICE_AUTH_HEADER;
    }),
  );

  return {
    ...protectedHeadersRemoved,
    [SERVICE_CALLER_HEADER]: caller.callerId,
    [SERVICE_AUTH_HEADER]: caller.credential,
  };
}
