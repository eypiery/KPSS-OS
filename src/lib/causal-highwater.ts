/**
 * @fileoverview W4-R — the per-session causal write-highwater of the BFF (docs/architecture/W4O_TO_W4T_READ_PATH.md
 * "W4-R"; PLATFORM_ARCHITECTURE §R6).
 *
 * After a dashboard-input command commits, its server action records the command's `causal` position
 * (`{ stream, streamSequence }`, validated with `causalWriteOf`) here; the dashboard passes the highwater to the read
 * route, and a tile whose source the read model has not applied up to the highwater is served from one selective
 * authoritative fallback. The guarantee is CAUSAL to this browser session only (§R6) — another device reads the
 * projection as it is.
 *
 * Storage: ONE httpOnly, SameSite=Lax cookie PER SOURCE (Secure in production), path `/`: the name is fixed per known
 * source ({@link CAUSAL_HIGHWATER_SOURCE_COOKIES}; five sources, so at most five cookies — an unknown source name is never
 * written or read), each value at most {@link CAUSAL_HIGHWATER_MAX_SOURCE_COOKIE_LENGTH} characters:
 * `v2.<issuedAt base36>.<base64url "source:sequence">.<HMAC-SHA256>`. The MAC binds the version, the cookie's source, the
 * issue time, the payload AND the signed-in learner (whose id is never written into the cookie); the payload must be
 * exactly one entry of that same source. So a tampered, foreign, swapped (another source's value under this name),
 * oversized, future-dated or older-than-{@link CAUSAL_HIGHWATER_TTL_SECONDS} cookie reads as NO entry — never as an
 * error — and the other sources' cookies are unaffected. Reading merges the per-source entries (per source the max).
 *
 * Legacy: the earlier single cookie ({@link CAUSAL_HIGHWATER_LEGACY_COOKIE}, `v1.<...>`, all sources in one value, same
 * signing / TTL / size rules) is still READ and merged, then superseded: recording a source folds the legacy entry of
 * that source into its own cookie, and once every legacy entry is covered by a per-source cookie (or the legacy value is
 * invalid) the legacy cookie is expired. Recording never rewrites another source's cookie, so the migration itself
 * cannot drop a concurrent write.
 *
 * Secret: `CAUSAL_HIGHWATER_SECRET` (>= 32 characters). Outside production a fixed local placeholder is used when it is
 * unset; in production an unset or short secret disables the mechanism (nothing is written, everything reads empty), so
 * read-your-writes degrades to the plain W4-Q behaviour — the command and the page are never affected.
 *
 * Concurrency (W4-R "Known limits"): recording is read-merge-write on the ONE cookie of the command's source, from the
 * cookie the request CAME with. Two tabs writing DIFFERENT sources at the same moment touch different cookies, so
 * neither is lost. Within one tab Next queues server actions, so each request carries the previous response's cookie.
 * Only two tabs writing the SAME source at the same moment can still lose the higher sequence (the browser keeps the
 * last Set-Cookie of that name); that tile may then show the projection until it catches up. Cookies offer no
 * server-side merge across in-flight responses.
 *
 * Failure isolation: every function here swallows its own failures. Recording never throws into a server action and
 * never blocks the command (it runs after the commit and touches only the cookie jar).
 */

import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import {
  LEARNER_HOME_SOURCE_NAMES,
  formatLearnerHomeCausalHighwater,
  isCausalWriteToken,
  normalizeCausalHighwater,
  parseLearnerHomeCausalHighwater,
  type CausalWriteToken,
  type LearnerHomeCausalHighwater,
  type LearnerHomeSourceName,
} from "@kpss/contracts";

/** The earlier single cookie (all sources in one value): read, merged and superseded, never written with content. */
export const CAUSAL_HIGHWATER_LEGACY_COOKIE = "kpss_causal_hw";
/** Upper bound of the legacy cookie value; a longer value is never parsed. */
export const CAUSAL_HIGHWATER_MAX_COOKIE_LENGTH = 512;
/** Upper bound of one per-source cookie value; a longer value is never parsed (the largest real one is ~120). */
export const CAUSAL_HIGHWATER_MAX_SOURCE_COOKIE_LENGTH = 160;
/** A highwater older than this is dropped (the projection has long caught up, or the producer was reset). */
export const CAUSAL_HIGHWATER_TTL_SECONDS = 60 * 60;

/** The cookie name of each known source (`kpss_causal_hw_<source with "." as "_">`); nothing else is ever used. */
export const CAUSAL_HIGHWATER_SOURCE_COOKIES: Readonly<Record<LearnerHomeSourceName, string>> = Object.freeze(
  Object.fromEntries(
    LEARNER_HOME_SOURCE_NAMES.map((source) => [source, `${CAUSAL_HIGHWATER_LEGACY_COOKIE}_${source.replace(/\./g, "_")}`]),
  ) as Record<LearnerHomeSourceName, string>,
);

/** Tolerated clock skew for an issue time in the future. */
const FUTURE_SKEW_SECONDS = 60;
const LEGACY_VERSION = "v1";
const SOURCE_VERSION = "v2";
const SECRET_ENV = "CAUSAL_HIGHWATER_SECRET";
const MIN_SECRET_LENGTH = 32;
/** Local development / test only — never used when NODE_ENV is production. */
const LOCAL_PLACEHOLDER_SECRET = "kpss-local-causal-highwater-placeholder-not-for-production";

const LEGACY_VALUE_RE = /^v1\.([0-9a-z]{1,11})\.([A-Za-z0-9_-]{1,400})\.([A-Za-z0-9_-]{43})$/;
const SOURCE_VALUE_RE = /^v2\.([0-9a-z]{1,11})\.([A-Za-z0-9_-]{1,96})\.([A-Za-z0-9_-]{43})$/;

const KNOWN_SOURCES: ReadonlySet<string> = new Set<string>(LEARNER_HOME_SOURCE_NAMES);

function isKnownSource(source: unknown): source is LearnerHomeSourceName {
  return typeof source === "string" && KNOWN_SOURCES.has(source);
}

export interface CausalHighwaterCodecOptions {
  /** The signed-in learner the highwater belongs to. */
  readonly userId: string;
  readonly secret: string;
  /** Epoch milliseconds (test seam). */
  readonly nowMs: number;
}

function legacyMac(secret: string, userId: string, issuedAt: string, payload: string): string {
  return createHmac("sha256", secret)
    .update(`${LEGACY_VERSION}|${userId.toLowerCase()}|${issuedAt}|${payload}`)
    .digest("base64url");
}

function sourceMac(secret: string, source: LearnerHomeSourceName, userId: string, issuedAt: string, payload: string): string {
  return createHmac("sha256", secret)
    .update(`${SOURCE_VERSION}|${source}|${userId.toLowerCase()}|${issuedAt}|${payload}`)
    .digest("base64url");
}

function macMatches(expected: string, given: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** True iff a base36 issue time is a safe integer within [now - TTL, now + skew]. */
function isFresh(issuedAt: string, nowMs: number): boolean {
  const issuedAtSeconds = Number.parseInt(issuedAt, 36);
  const nowSeconds = Math.floor(nowMs / 1000);
  if (!Number.isSafeInteger(issuedAtSeconds)) return false;
  return issuedAtSeconds <= nowSeconds + FUTURE_SKEW_SECONDS && nowSeconds - issuedAtSeconds <= CAUSAL_HIGHWATER_TTL_SECONDS;
}

// ---------------------------------------------------------------------------------------------------------------------
// Per-source codec (v2)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The signed per-source cookie value of `token`, or `null` for an invalid token / unknown source or a value that would
 * exceed {@link CAUSAL_HIGHWATER_MAX_SOURCE_COOKIE_LENGTH}.
 */
export function signCausalSourceEntry(token: CausalWriteToken, options: CausalHighwaterCodecOptions): string | null {
  if (!isCausalWriteToken(token)) return null;
  const wire = formatLearnerHomeCausalHighwater([token]);
  if (wire.length === 0) return null;
  const issuedAt = Math.floor(options.nowMs / 1000).toString(36);
  const payload = Buffer.from(wire, "utf8").toString("base64url");
  const value = `${SOURCE_VERSION}.${issuedAt}.${payload}.${sourceMac(options.secret, token.stream, options.userId, issuedAt, payload)}`;
  return value.length <= CAUSAL_HIGHWATER_MAX_SOURCE_COOKIE_LENGTH ? value : null;
}

/**
 * The entry a per-source cookie value carries for `source`, or `undefined` for an unknown source or anything that is
 * not a fresh, untampered value signed for this learner, this secret AND this source.
 */
export function verifyCausalSourceEntry(
  source: string,
  value: string | undefined,
  options: CausalHighwaterCodecOptions,
): CausalWriteToken | undefined {
  if (!isKnownSource(source)) return undefined;
  if (typeof value !== "string" || value.length === 0 || value.length > CAUSAL_HIGHWATER_MAX_SOURCE_COOKIE_LENGTH) return undefined;
  const m = SOURCE_VALUE_RE.exec(value);
  if (m === null) return undefined;
  const [, issuedAt, payload, signature] = m;
  if (!macMatches(sourceMac(options.secret, source, options.userId, issuedAt, payload), signature)) return undefined;
  if (!isFresh(issuedAt, options.nowMs)) return undefined;
  const parsed = parseLearnerHomeCausalHighwater(Buffer.from(payload, "base64url").toString("utf8"));
  if (parsed === null || parsed.length !== 1 || parsed[0].stream !== source) return undefined;
  return parsed[0];
}

// ---------------------------------------------------------------------------------------------------------------------
// Legacy single-cookie codec (v1) — read and superseded
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The legacy (v1, all sources in one value) signed value of `highwater`, or `null` when it is empty or would exceed the
 * bound. Production code no longer writes it; it stays to describe (and test) the format that is still read.
 */
export function signCausalHighwater(highwater: LearnerHomeCausalHighwater, options: CausalHighwaterCodecOptions): string | null {
  const wire = formatLearnerHomeCausalHighwater(highwater);
  if (wire.length === 0) return null;
  const issuedAt = Math.floor(options.nowMs / 1000).toString(36);
  const payload = Buffer.from(wire, "utf8").toString("base64url");
  const value = `${LEGACY_VERSION}.${issuedAt}.${payload}.${legacyMac(options.secret, options.userId, issuedAt, payload)}`;
  return value.length <= CAUSAL_HIGHWATER_MAX_COOKIE_LENGTH ? value : null;
}

/**
 * The highwater a legacy cookie value carries, or `[]` for anything that is not a fresh, untampered value signed for
 * this learner with this secret.
 */
export function verifyCausalHighwater(value: string | undefined, options: CausalHighwaterCodecOptions): CausalWriteToken[] {
  if (typeof value !== "string" || value.length === 0 || value.length > CAUSAL_HIGHWATER_MAX_COOKIE_LENGTH) return [];
  const m = LEGACY_VALUE_RE.exec(value);
  if (m === null) return [];
  const [, issuedAt, payload, signature] = m;
  if (!macMatches(legacyMac(options.secret, options.userId, issuedAt, payload), signature)) return [];
  if (!isFresh(issuedAt, options.nowMs)) return [];
  return parseLearnerHomeCausalHighwater(Buffer.from(payload, "base64url").toString("utf8")) ?? [];
}

// ---------------------------------------------------------------------------------------------------------------------
// Session cookies
// ---------------------------------------------------------------------------------------------------------------------

/** The signing secret, or `null` when the mechanism is disabled (production without a usable secret). */
export function causalHighwaterSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const configured = env[SECRET_ENV];
  if (typeof configured === "string" && configured.length >= MIN_SECRET_LENGTH) return configured;
  return env.NODE_ENV === "production" ? null : LOCAL_PLACEHOLDER_SECRET;
}

let reportedDisabled = false;

function secretOrReport(): string | null {
  const secret = causalHighwaterSecret();
  if (secret === null && !reportedDisabled) {
    reportedDisabled = true;
    // The variable NAME only — never a value.
    console.warn(`[causal-highwater] disabled: ${SECRET_ENV} is not set to a usable value.`);
  }
  return secret;
}

interface CookieReader {
  get(name: string): { value: string } | undefined;
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

function readSourceEntry(jar: CookieReader, source: LearnerHomeSourceName, options: CausalHighwaterCodecOptions): CausalWriteToken | undefined {
  return verifyCausalSourceEntry(source, jar.get(CAUSAL_HIGHWATER_SOURCE_COOKIES[source])?.value, options);
}

/** The merged highwater of the per-source cookies and the (still valid) legacy cookie: per source the max. */
function readMerged(jar: CookieReader, options: CausalHighwaterCodecOptions): CausalWriteToken[] {
  const perSource: CausalWriteToken[] = [];
  for (const source of LEARNER_HOME_SOURCE_NAMES) {
    const entry = readSourceEntry(jar, source, options);
    if (entry !== undefined) perSource.push(entry);
  }
  return normalizeCausalHighwater([...perSource, ...verifyCausalHighwater(jar.get(CAUSAL_HIGHWATER_LEGACY_COOKIE)?.value, options)]);
}

/** The current session's highwater for `userId` (`[]` when absent, invalid, expired, disabled or outside a request). */
export async function readCausalHighwater(userId: string): Promise<CausalWriteToken[]> {
  try {
    const secret = secretOrReport();
    if (secret === null) return [];
    return readMerged(await cookies(), { userId, secret, nowMs: Date.now() });
  } catch {
    return [];
  }
}

/**
 * Raises the session's highwater of `token.stream` to `token` (the max of its own cookie, the legacy entry and the
 * token) after a committed command, touching ONLY that source's cookie (plus expiring a fully superseded legacy cookie).
 * `undefined` (the command emitted nothing, or the owner response carried no valid position) and an invalid token or
 * unknown source change nothing. Never throws.
 */
export async function recordCausalWrite(userId: string, token: CausalWriteToken | undefined): Promise<void> {
  if (token === undefined || !isCausalWriteToken(token)) return;
  try {
    const secret = secretOrReport();
    if (secret === null) return;
    const jar = await cookies();
    const options: CausalHighwaterCodecOptions = { userId, secret, nowMs: Date.now() };
    const source = token.stream;

    const legacyValue = jar.get(CAUSAL_HIGHWATER_LEGACY_COOKIE)?.value;
    const legacy = verifyCausalHighwater(legacyValue, options);
    const own = readSourceEntry(jar, source, options);
    const legacyOwn = legacy.find((t) => t.stream === source);
    const sequence = Math.max(token.streamSequence, own?.streamSequence ?? 0, legacyOwn?.streamSequence ?? 0);

    const value = signCausalSourceEntry({ stream: source, streamSequence: sequence }, options);
    if (value === null) return;
    jar.set(CAUSAL_HIGHWATER_SOURCE_COOKIES[source], value, cookieOptions(CAUSAL_HIGHWATER_TTL_SECONDS));

    // Supersede the legacy cookie once it carries nothing a per-source cookie does not (an invalid value carries nothing).
    if (typeof legacyValue === "string" && legacyValue.length > 0) {
      const superseded = legacy.every((t) =>
        t.stream === source ? sequence >= t.streamSequence : (readSourceEntry(jar, t.stream, options)?.streamSequence ?? 0) >= t.streamSequence,
      );
      if (superseded) jar.set(CAUSAL_HIGHWATER_LEGACY_COOKIE, "", cookieOptions(0));
    }
  } catch {
    // Read-your-writes is an optimisation of the read path: a failure here never fails the command.
  }
}

/** Test seam: forget that the disabled state was reported. */
export function resetCausalHighwaterReport(): void {
  reportedDisabled = false;
}
