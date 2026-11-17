/**
 * W6-A (WAVE6_EXECUTION_BRIEF §4 "W6-A", commit 1) — the ONE shared capture of the legacy content-api output.
 *
 * Used by:
 *   - `scripts/content-delivery/capture-legacy-output.ts` (the operator CLI that (re)writes the golden fixture);
 *   - `services/content-api/src/__tests__/w6-legacy-output-golden.test.ts` (A: fixture ≡ live app, normalized);
 *   - W6-D's `legacy-parity.test.ts` (read-only for D) and W6-X0's driver `capture` step (normalization only).
 *
 * What it captures (all in-process, no network outside loopback, no source edit of the app):
 *   - public routes: `/v1/meta`, `/v1/content/version`, `/v1/content/catalog`, `/v1/subjects`,
 *     `/v1/subjects/:slug/topics` for every subject `/v1/subjects` lists, `/v1/topics/:slug` for every topic those lists
 *     name — status, sha256 of the RFC 8785 bytes of the NORMALIZED body and the full normalized body;
 *   - 404 samples (unknown subject, unknown topic, unmatched route) — stored in full (no answer material);
 *   - `POST /v1/internal/game/question-sets` over a fixed matrix (1 karisik, every subject in `ders` mode, every topic in
 *     `konu` mode, one unknown-subject and one unknown-topic scope; fixed `runId`s; `count` 10), sent with the Stage-1
 *     credential exactly as `ContentServiceClient` sends it. A 2xx case is stored as a DIGEST ONLY (it carries answer
 *     material, which is never committed); a non-2xx case is stored in full (its message carries the scope label).
 *
 * Response headers are NOT part of the golden (W6-D / W6-F add cache headers and `x-content-generation`); status codes
 * are. Every body field other than the three documented C11 normalization rules — incl. `revision` — is compared
 * byte for byte.
 *
 * Fixed config (never `loadConfig()` defaults — `NODE_ENV` differs between tsx and vitest): see {@link GOLDEN_APP_CONFIG}.
 */

import { createHash } from "node:crypto";
import { HEADER_REQUEST_ID, keCanonicalJson } from "@kpss/contracts";
import { createServiceAuthHeaders } from "@kpss/service-core";
import { createContentApp, type ContentAppInstance } from "../../app.js";

/** Synthetic Stage-1 credential of the `core` caller (never a real secret; only ever sent to a loopback test app). */
export const W6_GOLDEN_CALLER_SECRET = "w6-golden-synthetic-core-to-content-credential";
/** The caller id `ContentServiceClient` authenticates as (`src/lib/api-edge/service-credentials.ts`). */
export const W6_GOLDEN_CALLER_ID = "core";

/** The fixed app config every capture uses (A, D's legacy parity, the CLI). */
export const GOLDEN_APP_CONFIG = Object.freeze({
  serviceName: "kpss-content-api",
  environment: "w6-golden",
  port: 0,
  serviceAuthCallersJson: JSON.stringify({ [W6_GOLDEN_CALLER_ID]: W6_GOLDEN_CALLER_SECRET }),
});

export const LEGACY_OUTPUT_FORMAT = "kpss-w6-legacy-delivery-output/v1" as const;
/** Repo-relative path of the committed golden fixture (pinned to the study-content revision it was captured at). */
export const LEGACY_OUTPUT_FIXTURE = "services/content-api/src/__tests__/fixtures/w6-legacy-delivery-output.rev-c46701e1.json";
export const LEGACY_OUTPUT_REVISION = "rev-c46701e1" as const;
/** The internal-game request size of every matrix case. */
export const GOLDEN_GAME_COUNT = 10;
export const GOLDEN_UNKNOWN_SUBJECT = "w6-golden-unknown-subject";
export const GOLDEN_UNKNOWN_TOPIC = "w6-golden-unknown-topic";
/** The subject the unknown-topic case is scoped to (a real subject, so the fallback label is that subject's label). */
export const GOLDEN_UNKNOWN_TOPIC_SUBJECT = "matematik";
export const GOLDEN_NOT_FOUND_PATHS = Object.freeze([
  `/v1/subjects/${GOLDEN_UNKNOWN_SUBJECT}/topics`,
  `/v1/topics/${GOLDEN_UNKNOWN_TOPIC}`,
  "/v1/w6-golden-unmatched-route",
]);

// ---------------------------------------------------------------------------------------------------------------------
// LEGACY_NORMALIZATION — exactly the three C11 rules (WAVE6_EXECUTION_BRIEF §1 C11, §4 W6-A)
// ---------------------------------------------------------------------------------------------------------------------

export interface LegacyDropRule {
  /** Stable id, `"<exact request path> $.<json path>"`. */
  readonly id: string;
  /** The exact request path the rule applies to (never a route template, never a prefix). */
  readonly requestPath: string;
  /** The exact JSON path below the root, as member names. */
  readonly jsonPath: readonly string[];
}

export interface LegacyEnvelopeRule {
  readonly id: string;
  /** Members of `$.error` dropped on every non-2xx body. */
  readonly drop: readonly string[];
  /** Members that stay byte-compared (documentation of the rule; everything not in `drop` stays). */
  readonly keep: readonly string[];
}

const freezeRule = (requestPath: string, jsonPath: string[]): LegacyDropRule =>
  Object.freeze({ id: `${requestPath} $.${jsonPath.join(".")}`, requestPath, jsonPath: Object.freeze(jsonPath) });

/**
 * The one documented normalization of the static → generation switch, applied before hashing and storing, both at
 * capture and at comparison:
 *   1. `/v1/meta` drops `$.uptimeSeconds` (wall-clock dependent);
 *   2. the additive `generationId` (D-W6-8, added by W6-D to `ContentVersionDto` ONLY) is dropped at exactly its two
 *      JSON paths — `$.contentVersion.generationId` on `/v1/meta` and `$.generationId` on `/v1/content/version`; a
 *      `generationId` anywhere else (e.g. top-level on `/v1/meta`) is NOT dropped and so fails parity;
 *   3. every non-2xx `ServiceError` envelope drops `error.timestamp` and `error.requestId`; `success`, `error.code`,
 *      `error.message`, `error.statusCode`, `error.details` and the status code stay byte-compared.
 */
export const LEGACY_NORMALIZATION = Object.freeze({
  dropRules: Object.freeze([
    freezeRule("/v1/meta", ["uptimeSeconds"]),
    freezeRule("/v1/meta", ["contentVersion", "generationId"]),
    freezeRule("/v1/content/version", ["generationId"]),
  ]),
  nonSuccessEnvelope: Object.freeze({
    id: "non-2xx $.error.timestamp $.error.requestId",
    drop: Object.freeze(["timestamp", "requestId"]),
    keep: Object.freeze(["success", "error.code", "error.message", "error.statusCode", "error.details"]),
  }) as LegacyEnvelopeRule,
});

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Applies {@link LEGACY_NORMALIZATION} to one response body (never mutates the input). `requestPath` is the exact path
 * that was requested (query string excluded); `status` the HTTP status code.
 */
export function normalizeLegacyBody(requestPath: string, status: number, body: unknown): unknown {
  const out = deepClone(body);
  for (const rule of LEGACY_NORMALIZATION.dropRules) {
    if (rule.requestPath !== requestPath) continue;
    let node: unknown = out;
    for (let i = 0; i < rule.jsonPath.length - 1; i++) {
      node = isPlainObject(node) ? node[rule.jsonPath[i]!] : undefined;
    }
    const leaf = rule.jsonPath[rule.jsonPath.length - 1]!;
    if (isPlainObject(node)) delete node[leaf];
  }
  if (status < 200 || status > 299) {
    const error = isPlainObject(out) ? out.error : undefined;
    if (isPlainObject(error)) {
      for (const member of LEGACY_NORMALIZATION.nonSuccessEnvelope.drop) delete error[member];
    }
  }
  return out;
}

/** Lowercase hex sha256 of the UTF-8 bytes of the RFC 8785 canonical JSON of a value. */
export function sha256OfCanonical(value: unknown): string {
  return createHash("sha256").update(keCanonicalJson(value), "utf8").digest("hex");
}

// ---------------------------------------------------------------------------------------------------------------------
// Capture
// ---------------------------------------------------------------------------------------------------------------------

export interface LegacyRouteCapture {
  readonly method: "GET";
  readonly path: string;
  /** The route template the path hits (for coverage checks), or `null` for an unmatched path. */
  readonly route: string | null;
  readonly status: number;
  /** sha256 of the RFC 8785 bytes of the normalized body. */
  readonly sha256: string;
  /** The normalized body (public routes and 404 samples only). */
  readonly body: unknown;
}

export interface GoldenGameRequest {
  mode: "karisik" | "ders" | "konu";
  subjectSlug?: string;
  topicSlug?: string;
  count: number;
  runId: string;
}

export interface LegacyGameCapture {
  /** Stable case id, e.g. `karisik`, `ders:tarih`, `konu:matematik/MAT-03-…`, `unknown-subject`, `unknown-topic`. */
  readonly caseId: string;
  readonly request: GoldenGameRequest;
  readonly status: number;
  readonly sha256: string;
  /** Present ONLY for a non-2xx case (no answer material); a 2xx case is digest-only. */
  readonly body?: unknown;
}

export interface LegacyOutputCapture {
  readonly format: typeof LEGACY_OUTPUT_FORMAT;
  readonly revision: string;
  readonly config: { readonly serviceName: string; readonly environment: string };
  readonly normalization: readonly string[];
  readonly public: readonly LegacyRouteCapture[];
  readonly notFound: readonly LegacyRouteCapture[];
  readonly internalGame: readonly LegacyGameCapture[];
}

export interface CaptureOptions {
  /** The Stage-1 credential sent on every internal-game request (default {@link W6_GOLDEN_CALLER_SECRET}). */
  readonly callerSecret?: string;
  /** Extra headers for every request (tests use it to vary `x-request-id`). */
  readonly extraHeaders?: Readonly<Record<string, string>>;
}

export interface InProcessCaptureOptions extends CaptureOptions {
  /**
   * Builds the app to capture from (default: `createContentApp({ config: GOLDEN_APP_CONFIG })`, i.e. the baked
   * generation once W6-D has switched the routes). A caller that passes its own factory (e.g. W6-D with an explicit
   * `generations` source) MUST use {@link GOLDEN_APP_CONFIG} as the config, or `/v1/meta` cannot match the fixture.
   */
  readonly createApp?: () => ContentAppInstance | Promise<ContentAppInstance>;
}

let requestCounter = 0;
function nextRequestId(): string {
  requestCounter += 1;
  return `w6-golden-capture-${requestCounter}`;
}

async function readJson(res: Response, where: string): Promise<unknown> {
  const text = await res.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(`legacy capture: ${where} answered a non-JSON body (status ${res.status})`);
  }
}

async function captureGet(
  baseUrl: string,
  path: string,
  route: string | null,
  options: CaptureOptions,
): Promise<LegacyRouteCapture> {
  const res = await fetch(`${baseUrl}${path}`, {
    headers: { [HEADER_REQUEST_ID]: nextRequestId(), ...(options.extraHeaders ?? {}) },
  });
  const body = normalizeLegacyBody(path, res.status, await readJson(res, `GET ${path}`));
  return { method: "GET", path, route, status: res.status, sha256: sha256OfCanonical(body), body };
}

async function captureGame(
  baseUrl: string,
  caseId: string,
  request: GoldenGameRequest,
  options: CaptureOptions,
): Promise<LegacyGameCapture> {
  const headers = createServiceAuthHeaders(
    { callerId: W6_GOLDEN_CALLER_ID, credential: options.callerSecret ?? W6_GOLDEN_CALLER_SECRET },
    {
      "Content-Type": "application/json",
      [HEADER_REQUEST_ID]: nextRequestId(),
      ...(options.extraHeaders ?? {}),
    },
  );
  const path = "/v1/internal/game/question-sets";
  const res = await fetch(`${baseUrl}${path}`, { method: "POST", headers, body: JSON.stringify(request) });
  const body = normalizeLegacyBody(path, res.status, await readJson(res, `POST ${path} ${caseId}`));
  const sha256 = sha256OfCanonical(body);
  if (res.status >= 200 && res.status <= 299) return { caseId, request, status: res.status, sha256 };
  return { caseId, request, status: res.status, sha256, body };
}

function asArray(value: unknown, where: string): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.some((v) => !isPlainObject(v))) {
    throw new Error(`legacy capture: ${where} is not an array of objects`);
  }
  return value as Record<string, unknown>[];
}

function slugOf(row: Record<string, unknown>, where: string): string {
  if (typeof row.slug !== "string" || row.slug.length === 0) throw new Error(`legacy capture: ${where} row without slug`);
  return row.slug;
}

/** The fixed internal-game matrix for a subject/topic listing (deterministic order and `runId`s). */
export function goldenGameMatrix(
  subjects: ReadonlyArray<{ slug: string; topics: readonly string[] }>,
): Array<{ caseId: string; request: GoldenGameRequest }> {
  const matrix: Array<{ caseId: string; request: GoldenGameRequest }> = [
    { caseId: "karisik", request: { mode: "karisik", count: GOLDEN_GAME_COUNT, runId: "w6-golden-karisik" } },
  ];
  for (const s of subjects) {
    matrix.push({
      caseId: `ders:${s.slug}`,
      request: { mode: "ders", subjectSlug: s.slug, count: GOLDEN_GAME_COUNT, runId: `w6-golden-ders-${s.slug}` },
    });
  }
  for (const s of subjects) {
    for (const t of s.topics) {
      matrix.push({
        caseId: `konu:${s.slug}/${t}`,
        request: { mode: "konu", subjectSlug: s.slug, topicSlug: t, count: GOLDEN_GAME_COUNT, runId: `w6-golden-konu-${t}` },
      });
    }
  }
  matrix.push({
    caseId: "unknown-subject",
    request: { mode: "ders", subjectSlug: GOLDEN_UNKNOWN_SUBJECT, count: GOLDEN_GAME_COUNT, runId: "w6-golden-unknown-subject" },
  });
  matrix.push({
    caseId: "unknown-topic",
    request: {
      mode: "konu",
      subjectSlug: GOLDEN_UNKNOWN_TOPIC_SUBJECT,
      topicSlug: GOLDEN_UNKNOWN_TOPIC,
      count: GOLDEN_GAME_COUNT,
      runId: "w6-golden-unknown-topic",
    },
  });
  return matrix;
}

/**
 * Captures the legacy output of a RUNNING content-api at `baseUrl` (the subject and topic lists are read from the app
 * itself, so a store-backed app that lost a subject or topic produces a shorter capture and fails the comparison).
 */
export async function captureLegacyOutputAt(baseUrl: string, options: CaptureOptions = {}): Promise<LegacyOutputCapture> {
  const pub: LegacyRouteCapture[] = [];
  for (const [path, route] of [
    ["/v1/meta", "GET /v1/meta"],
    ["/v1/content/version", "GET /v1/content/version"],
    ["/v1/content/catalog", "GET /v1/content/catalog"],
    ["/v1/subjects", "GET /v1/subjects"],
  ] as const) {
    pub.push(await captureGet(baseUrl, path, route, options));
  }
  const subjectsCapture = pub[3]!;
  if (subjectsCapture.status !== 200) throw new Error(`legacy capture: /v1/subjects answered ${subjectsCapture.status}`);
  const subjects: Array<{ slug: string; topics: string[] }> = [];
  for (const row of asArray(subjectsCapture.body, "/v1/subjects")) {
    const slug = slugOf(row, "/v1/subjects");
    const path = `/v1/subjects/${encodeURIComponent(slug)}/topics`;
    const topicsCapture = await captureGet(baseUrl, path, "GET /v1/subjects/:slug/topics", options);
    pub.push(topicsCapture);
    if (topicsCapture.status !== 200) throw new Error(`legacy capture: ${path} answered ${topicsCapture.status}`);
    subjects.push({ slug, topics: asArray(topicsCapture.body, path).map((t) => slugOf(t, path)) });
  }
  for (const s of subjects) {
    for (const t of s.topics) {
      pub.push(await captureGet(baseUrl, `/v1/topics/${encodeURIComponent(t)}`, "GET /v1/topics/:slug", options));
    }
  }

  const notFound: LegacyRouteCapture[] = [];
  for (const path of GOLDEN_NOT_FOUND_PATHS) {
    const route = path.startsWith("/v1/subjects/")
      ? "GET /v1/subjects/:slug/topics"
      : path.startsWith("/v1/topics/")
        ? "GET /v1/topics/:slug"
        : null;
    notFound.push(await captureGet(baseUrl, path, route, options));
  }

  const internalGame: LegacyGameCapture[] = [];
  for (const { caseId, request } of goldenGameMatrix(subjects)) {
    internalGame.push(await captureGame(baseUrl, caseId, request, options));
  }

  const version = pub[1]!.body;
  const revision = isPlainObject(version) && typeof version.revision === "string" ? version.revision : "";
  const meta = pub[0]!.body;
  return {
    format: LEGACY_OUTPUT_FORMAT,
    revision,
    config: {
      serviceName: isPlainObject(meta) && typeof meta.service === "string" ? meta.service : "",
      environment: isPlainObject(meta) && typeof meta.environment === "string" ? meta.environment : "",
    },
    normalization: [...LEGACY_NORMALIZATION.dropRules.map((r) => r.id), LEGACY_NORMALIZATION.nonSuccessEnvelope.id],
    public: pub,
    notFound,
    internalGame,
  };
}

/**
 * Boots the content-api IN-PROCESS with {@link GOLDEN_APP_CONFIG} (no source edit, no `loadConfig()` defaults), listens on
 * loopback, captures, closes. This is the capture A's golden test, the CLI and W6-D's legacy-parity test share.
 */
export async function captureLegacyOutput(options: InProcessCaptureOptions = {}): Promise<LegacyOutputCapture> {
  const app = options.createApp ? await options.createApp() : createContentApp({ config: { ...GOLDEN_APP_CONFIG } });
  try {
    const { port } = await app.server.listen(0, "127.0.0.1");
    return await captureLegacyOutputAt(`http://127.0.0.1:${port}`, options);
  } finally {
    await app.close();
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Fixture serialization and comparison
// ---------------------------------------------------------------------------------------------------------------------

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) out[key] = sortKeysDeep(value[key]);
    return out;
  }
  return value;
}

/** Deterministic fixture text: members sorted by UTF-16 code units, 2-space indentation, LF, one trailing newline. */
export function serializeLegacyOutput(capture: LegacyOutputCapture): string {
  return `${JSON.stringify(sortKeysDeep(capture), null, 2)}\n`;
}

export function parseLegacyOutput(text: string): LegacyOutputCapture {
  const parsed = JSON.parse(text) as LegacyOutputCapture;
  if (!isPlainObject(parsed) || parsed.format !== LEGACY_OUTPUT_FORMAT) {
    throw new Error(`legacy capture: not a ${LEGACY_OUTPUT_FORMAT} document`);
  }
  return parsed;
}

/**
 * Differences between two captures, as human-readable lines naming the path / case (empty = identical). Compares the
 * entry lists, each status, each normalized-body digest and (where stored) each normalized body via its RFC 8785 bytes.
 */
export function diffLegacyOutput(expected: LegacyOutputCapture, actual: LegacyOutputCapture): string[] {
  const diffs: string[] = [];
  if (expected.revision !== actual.revision) diffs.push(`revision: ${expected.revision} != ${actual.revision}`);
  const routeKey = (c: LegacyRouteCapture) => `${c.method} ${c.path}`;
  const compareRoutes = (section: string, a: readonly LegacyRouteCapture[], b: readonly LegacyRouteCapture[]) => {
    const ak = a.map(routeKey);
    const bk = b.map(routeKey);
    if (ak.join("\n") !== bk.join("\n")) {
      const before = diffs.length;
      for (const k of ak) if (!bk.includes(k)) diffs.push(`${section}: missing ${k}`);
      for (const k of bk) if (!ak.includes(k)) diffs.push(`${section}: extra ${k}`);
      if (diffs.length === before) diffs.push(`${section}: entry order differs`);
    }
    const byKey = new Map(b.map((c) => [routeKey(c), c]));
    for (const e of a) {
      const g = byKey.get(routeKey(e));
      if (!g) continue;
      if (e.status !== g.status) diffs.push(`${section}: ${routeKey(e)} status ${e.status} != ${g.status}`);
      if (e.sha256 !== g.sha256) diffs.push(`${section}: ${routeKey(e)} body digest differs`);
      if (keCanonicalJson(e.body) !== keCanonicalJson(g.body)) diffs.push(`${section}: ${routeKey(e)} body differs`);
    }
  };
  compareRoutes("public", expected.public, actual.public);
  compareRoutes("notFound", expected.notFound, actual.notFound);

  const ek = expected.internalGame.map((c) => c.caseId);
  const ak = actual.internalGame.map((c) => c.caseId);
  if (ek.join("\n") !== ak.join("\n")) {
    const before = diffs.length;
    for (const k of ek) if (!ak.includes(k)) diffs.push(`internalGame: missing ${k}`);
    for (const k of ak) if (!ek.includes(k)) diffs.push(`internalGame: extra ${k}`);
    if (diffs.length === before) diffs.push("internalGame: case order differs");
  }
  const byCase = new Map(actual.internalGame.map((c) => [c.caseId, c]));
  for (const e of expected.internalGame) {
    const g = byCase.get(e.caseId);
    if (!g) continue;
    if (keCanonicalJson(e.request) !== keCanonicalJson(g.request)) diffs.push(`internalGame: ${e.caseId} request differs`);
    if (e.status !== g.status) diffs.push(`internalGame: ${e.caseId} status ${e.status} != ${g.status}`);
    if (e.sha256 !== g.sha256) diffs.push(`internalGame: ${e.caseId} body digest differs`);
    if ((e.body === undefined) !== (g.body === undefined)) diffs.push(`internalGame: ${e.caseId} body presence differs`);
    else if (e.body !== undefined && keCanonicalJson(e.body) !== keCanonicalJson(g.body)) {
      diffs.push(`internalGame: ${e.caseId} body differs`);
    }
  }
  return diffs;
}
