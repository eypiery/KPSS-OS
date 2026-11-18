/**
 * W6-X0 (WAVE6_EXECUTION_BRIEF §4 "W6-X0"; §1 C11, C12; §2 T6, T8) — the NODE half of the Wave 6 content-delivery outage
 * harness: a `CrossRuntimeNode` child script (`services/spring-platform/platform-foundation/src/test/java/dev/kpssos/
 * platform/foundation/testsupport/CrossRuntimeNode.java`) driven by `WaveSixPipelineHarness` / `WaveSixAuthoringOutageIT`
 * (platform-app) and by `src/test/w6-content-delivery-driver.test.ts`. Ownership passes to W6-X for R3 (additive
 * `parity` step only).
 *
 * Steps (argv[2]); configuration = ONE JSON object on stdin:
 *
 *  `serve`        long-running. `{ generationsRoot, pollMs?: 200, coupleToAuthoring?: { authoringUrl } }`. Builds the
 *                 content-api env from the config, ASSIGNS it onto `process.env` (this driver is its own child process;
 *                 `services/content-api/src/config.ts` reads `process.env` literally) and calls W6-E's exported
 *                 `startContentApi(process.env)` — the real wiring. Env: `CONTENT_GENERATIONS_DIR` = root,
 *                 `CONTENT_GENERATION_POLL_MS` = pollMs, port 0 on loopback, a DEAD `DATABASE_URL` (content-api must not
 *                 need one) and the Stage-1 registry `CONTENT_SERVICE_AUTH_CALLERS_JSON = {"core": W6_GOLDEN_CALLER_SECRET}`.
 *                 Prints `XRT-READY {"baseUrl": "<url>"}`. Refuses ONLY on missing tsx or a malformed stdin config: a
 *                 missing root / pointer is NOT refused (content-api then listens and answers readiness 503, W6-X Group 1).
 *                 NEGATIVE-CONTROL mode `coupleToAuthoring`: through `hooks.beforeListen` the driver registers ONE extra
 *                 test-only route `GET /v1/w6-coupled/catalog`, which runs `SELECT 1` through a `postgres` client on
 *                 `authoringUrl` (bounded timeout, application name {@link COUPLED_APPLICATION_NAME}) and then returns the
 *                 current generation's `catalog` artifact; any authoring failure → 503. The coupling code lives only here,
 *                 outside `services/content-api/src`, so W6-E's `content-api-no-db-fence` still holds. Without the flag no
 *                 extra route exists (the router answers 404).
 *  `capture`      one-shot. `{ baseUrl, out?: <file>, callerSecret? }`. The full route matrix of a RUNNING content-api as ONE
 *                 deterministic JSON (RFC 8785 bytes): W6-A's legacy matrix (`captureLegacyOutputAt`, incl. the
 *                 internal-game matrix sent with the Stage-1 credential exactly as `ContentServiceClient` sends it), the
 *                 public manifest, every READY public artifact it lists, every `ke_content_version` lookup, and delivery
 *                 404 samples — every body normalized by W6-A's `LEGACY_NORMALIZATION` (non-2xx: `error.timestamp` and
 *                 `error.requestId` dropped, C11 rule 3). Refuses (non-zero) if any internal-game case answered 401/403
 *                 (the capture would not be the served output). Result: `{sha256, bytes, out, internalGameCases,
 *                 internalGameAuthFailures, publicArtifacts, contentVersionLookups}`.
 *  `rollback`     one-shot. `{ generationsRoot, to?: <seq> }`. Runs W6-E's `delivery-generation-cli.ts rollback [--to <seq>]`
 *                 as a child with `CONTENT_GENERATIONS_DIR` = root. Result `{exitCode}`.
 *  `materialize`  one-shot. `{ backboneUrl, platformBaseUrl, serviceSecret, generationsRoot, timeoutMs? }`. Runs W6-M's
 *                 `materializer-index.ts` as a child under its pinned invocation contract (§4 W6-M): env built ONLY from
 *                 the config (`PLATFORM_EVENT_BACKBONE_DATABASE_URL`, `CONTENT_API_PLATFORM_BASE_URL`,
 *                 `CONTENT_API_PLATFORM_SERVICE_SECRET`, `CONTENT_GENERATIONS_DIR`) plus the OS variables a process needs
 *                 to start. Result `{exitCode, generationId}` — `generationId` parsed from M's `MATERIALIZED {...}` line
 *                 (null otherwise).
 *  `parity`       one-shot (W6-X, R3; additive — the four steps above are X0's, unchanged). `{ backboneUrl,
 *                 generationsRoot, out?: <file>, generation?: <seq>, timeoutMs? }`. Runs W6-P's
 *                 `scripts/content-delivery/run-delivery-parity.ts --backbone-url <backboneUrl> --generations-root <root>
 *                 --out <out> [--generation <seq>]` as a child (env = the OS variables only; the CLI reads no env).
 *                 `out` defaults to {@link DEFAULT_PARITY_OUT} (`SP/platform-app/target/w6-evidence/delivery-parity.json`,
 *                 git-ignored; W6-G's `collect-evidence.ts` indexes it). Result `{exitCode, status, findings, out}` —
 *                 `exitCode` is P's (0 CLEAN · 1 findings · 2 P's own refusal), `status` / `findings` parsed from P's
 *                 `DELIVERY_PARITY {...}` line (null when P printed none).
 *
 * Exit protocol (`CrossRuntimeNode.runOnce` fails the test on any non-zero exit): a one-shot step prints exactly one
 * `XRT-RESULT <json>` line and exits 0 whenever the step itself ran — INCLUDING when the program it ran ended non-zero
 * (that code is the result's `exitCode`). A step exits non-zero only for its OWN refusals: a missing root, pointer, URL,
 * secret or tsx (`serve`: missing tsx or malformed config only), or a capture with internal-game auth failures. Child
 * output goes to this driver's stderr, never stdout, so the one result line stays unambiguous.
 *
 * Synthetic, local values only; nothing here is a real credential. Placement: under `__tests__` (test code for the
 * Core-runtime boundary scan); not a vitest file.
 */

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";
import { HEADER_REQUEST_ID, keCanonicalJson } from "@kpss/contracts";
import {
  W6_GOLDEN_CALLER_ID,
  W6_GOLDEN_CALLER_SECRET,
  captureLegacyOutputAt,
  normalizeLegacyBody,
  sha256OfCanonical,
  type LegacyRouteCapture,
} from "../../../../services/content-api/src/__tests__/support/legacy-output";
import { loadCurrentGeneration } from "../../../../services/content-api/src/delivery/file-generation-store";
import type { GenerationStoreView } from "../../../../services/content-api/src/delivery/generation-store";
import { POINTER_FILE_NAME } from "../../../../services/content-api/src/delivery/pointer";
import { startContentApi } from "../../../../services/content-api/src/index";
import { REPO_ROOT, emitReady, emitResult, fail, readStdinJson } from "./core-db";

/** The `application_name` of the negative-control coupling client (WaveSixAuthoringOutageIT matches it in the proxy / pg_stat_activity). */
export const COUPLED_APPLICATION_NAME = "kpss-content-api-w6-coupled";
/** The coupled test-only route (exists only in `coupleToAuthoring` mode). */
export const COUPLED_ROUTE = "/v1/w6-coupled/catalog";
/** A dead Core database URL: content-api must start and serve without any database. */
export const DEAD_DATABASE_URL = "postgres://w6-dead:w6-dead@127.0.0.1:1/w6_dead";
export const DEFAULT_POLL_MS = 200;
export const CAPTURE_FORMAT = "kpss-w6-content-delivery-capture/v1" as const;
/** Delivery 404 samples: an unknown (well-formed) artifact key and an unknown content-version id. */
export const DELIVERY_NOT_FOUND_PATHS = Object.freeze([
  `/v1/content/artifacts/${"0".repeat(64)}`,
  "/v1/content/content-versions/00000000-0000-4000-8000-000000000000",
]);

const TSX_CLI = path.join(REPO_ROOT, "node_modules", "tsx", "dist", "cli.mjs");
const ROLLBACK_CLI = path.join(REPO_ROOT, "services", "content-api", "src", "delivery-generation-cli.ts");
const MATERIALIZER_INDEX = path.join(REPO_ROOT, "services", "content-api", "src", "materializer-index.ts");
/** OS variables a child Node process needs to start (Windows and POSIX); nothing context-specific. */
const OS_ENV_KEYS = ["PATH", "Path", "PATHEXT", "SystemRoot", "SYSTEMROOT", "windir", "ComSpec", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA"];
const DEFAULT_MATERIALIZE_TIMEOUT_MS = 10 * 60_000;
const DEFAULT_ROLLBACK_TIMEOUT_MS = 2 * 60_000;
/** W6-P's delivery-ready reconciliation CLI (driver step `parity`, W6-X). */
const PARITY_CLI = path.join(REPO_ROOT, "scripts", "content-delivery", "run-delivery-parity.ts");
/** Where the `parity` step writes P's report unless told otherwise (brief §4 W6-X; git-ignored `**\/target/`). */
export const DEFAULT_PARITY_OUT = path.join(REPO_ROOT, "services", "spring-platform", "platform-app", "target", "w6-evidence", "delivery-parity.json");
const DEFAULT_PARITY_TIMEOUT_MS = 5 * 60_000;

class Refusal extends Error {
  override name = "Refusal";
}

function refuse(message: string): never {
  throw new Refusal(message);
}

function requireString(config: Record<string, unknown>, key: string): string {
  const value = config[key];
  if (typeof value !== "string" || value.trim() === "") refuse(`${key} is required (non-empty string)`);
  return value;
}

function requireTsx(): void {
  if (!existsSync(TSX_CLI)) refuse("tsx is missing (node_modules/tsx/dist/cli.mjs); run `npm ci` at the repository root");
}

function isDirectory(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** A generations root that exists and holds a pointer (refusal otherwise). */
function requireGenerationsRoot(config: Record<string, unknown>): string {
  const root = path.resolve(requireString(config, "generationsRoot"));
  if (!isDirectory(root)) refuse("generationsRoot does not exist");
  if (!existsSync(path.join(root, POINTER_FILE_NAME))) refuse(`generationsRoot has no ${POINTER_FILE_NAME}`);
  return root;
}

function osEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of OS_ENV_KEYS) {
    const value = process.env[key as keyof NodeJS.ProcessEnv];
    if (typeof value === "string") env[key] = value;
  }
  return env;
}

interface ChildRun {
  exitCode: number;
  stdout: string[];
}

/** Runs `node tsx <script> ...args` with exactly `env`; child output is mirrored to this driver's stderr. */
function runTsx(script: string, args: string[], env: Record<string, string>, timeoutMs: number): Promise<ChildRun> {
  return new Promise((resolve, reject) => {
    // exactly `env` (no inherited variables); the cast only widens the type (the repo's ProcessEnv typing requires NODE_ENV)
    const childEnv = env as unknown as NodeJS.ProcessEnv;
    const child = spawn(process.execPath, [TSX_CLI, script, ...args], { cwd: REPO_ROOT, env: childEnv, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const stdout: string[] = [];
    let pending = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      process.stderr.write(chunk);
      pending += chunk;
      const lines = pending.split(/\r?\n/);
      pending = lines.pop() ?? "";
      stdout.push(...lines);
    });
    child.stderr.on("data", (chunk: Buffer) => process.stderr.write(chunk));
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Refusal(`${path.basename(script)} did not finish within ${timeoutMs} ms`));
    }, timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (pending) stdout.push(pending);
      if (code === null) {
        reject(new Refusal(`${path.basename(script)} ended by signal ${signal ?? "?"}`));
        return;
      }
      resolve({ exitCode: code, stdout });
    });
  });
}

function positiveInt(value: unknown, key: string, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) refuse(`${key} must be a positive integer`);
  return value;
}

// ---------------------------------------------------------------------------------------------------------------------
// serve
// ---------------------------------------------------------------------------------------------------------------------

interface ServeConfig {
  generationsRoot: string;
  pollMs: number;
  authoringUrl: string | null;
}

function parseServeConfig(config: Record<string, unknown>): ServeConfig {
  const generationsRoot = path.resolve(requireString(config, "generationsRoot"));
  const pollMs = positiveInt(config.pollMs, "pollMs", DEFAULT_POLL_MS);
  let authoringUrl: string | null = null;
  if (config.coupleToAuthoring !== undefined) {
    const couple = config.coupleToAuthoring;
    if (couple === null || typeof couple !== "object" || Array.isArray(couple)) refuse("coupleToAuthoring must be an object");
    authoringUrl = requireString(couple as Record<string, unknown>, "authoringUrl");
    let parsed: URL;
    try {
      parsed = new URL(authoringUrl);
    } catch {
      refuse("coupleToAuthoring.authoringUrl is not a URL");
    }
    if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") refuse("coupleToAuthoring.authoringUrl must be postgres://");
    if (!["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname)) refuse("coupleToAuthoring.authoringUrl must be local");
  }
  return { generationsRoot, pollMs, authoringUrl };
}

function jsonResponse(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });
}

/** The negative-control route: authoring `SELECT 1` (bounded), then the current generation's catalog artifact. */
function coupledCatalogHandler(root: string, authoringUrl: string): () => Promise<Response> {
  const sql = postgres(authoringUrl, {
    max: 1,
    connect_timeout: 3,
    idle_timeout: 0,
    max_lifetime: null,
    prepare: false,
    onnotice: () => undefined,
    connection: { application_name: COUPLED_APPLICATION_NAME },
  });
  let cached: { manifestKey: string; view: GenerationStoreView } | null = null;
  const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
    Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`authoring did not answer within ${ms} ms`)), ms))]);
  return async () => {
    try {
      const rows = await withTimeout(sql`SELECT 1 AS one`, 5_000);
      if (rows.length !== 1) throw new Error("authoring SELECT 1 returned no row");
    } catch (err) {
      return jsonResponse(503, { success: false, error: { code: "AUTHORING_UNAVAILABLE", message: (err as Error).message, statusCode: 503 } });
    }
    try {
      const { pointer, view } = cached ? await loadIfChanged(root, cached) : await loadCurrentGeneration(root);
      cached = { manifestKey: pointer.manifestKey, view };
      const resolved = view.resolve("catalog", "catalog");
      if (!resolved) return jsonResponse(503, { success: false, error: { code: "NO_CATALOG", message: "no catalog artifact", statusCode: 503 } });
      return new Response(resolved.artifact.canonicalText, {
        status: 200,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "x-content-generation": view.generationId },
      });
    } catch (err) {
      return jsonResponse(503, { success: false, error: { code: "NO_GENERATION", message: (err as Error).message, statusCode: 503 } });
    }
  };
}

async function loadIfChanged(
  root: string,
  cached: { manifestKey: string; view: GenerationStoreView },
): Promise<{ pointer: { manifestKey: string }; view: GenerationStoreView }> {
  const loaded = await loadCurrentGeneration(root);
  return loaded.pointer.manifestKey === cached.manifestKey ? { pointer: loaded.pointer, view: cached.view } : loaded;
}

async function serve(config: Record<string, unknown>): Promise<void> {
  requireTsx();
  const cfg = parseServeConfig(config);
  // the content-api env, assigned onto process.env (config.ts reads process.env literally, W6-E)
  const env: Record<string, string> = {
    CONTENT_GENERATIONS_DIR: cfg.generationsRoot,
    CONTENT_GENERATION_POLL_MS: String(cfg.pollMs),
    CONTENT_API_PORT: "0",
    CONTENT_API_HOST: "127.0.0.1",
    DATABASE_URL: DEAD_DATABASE_URL,
    CONTENT_SERVICE_AUTH_CALLERS_JSON: JSON.stringify({ [W6_GOLDEN_CALLER_ID]: W6_GOLDEN_CALLER_SECRET }),
  };
  Object.assign(process.env, env);
  delete process.env.CONTENT_SERVICE_SECRET;

  const authoringUrl = cfg.authoringUrl;
  const running = await startContentApi(
    process.env,
    authoringUrl === null
      ? undefined
      : { beforeListen: (app) => void app.server.get(COUPLED_ROUTE, coupledCatalogHandler(cfg.generationsRoot, authoringUrl)) },
  );
  emitReady({ baseUrl: running.baseUrl });
  const stop = () => {
    void running.close().finally(() => process.exit(0));
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  // stdin was fully read; keep the event loop alive until the parent destroys this process
  setInterval(() => undefined, 60_000);
}

// ---------------------------------------------------------------------------------------------------------------------
// capture
// ---------------------------------------------------------------------------------------------------------------------

let deliveryRequestCounter = 0;

async function captureRoute(baseUrl: string, requestPath: string, route: string | null): Promise<LegacyRouteCapture> {
  deliveryRequestCounter += 1;
  const res = await fetch(`${baseUrl}${requestPath}`, { headers: { [HEADER_REQUEST_ID]: `w6-x0-capture-${deliveryRequestCounter}` } });
  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    refuse(`GET ${requestPath} answered a non-JSON body (status ${res.status})`);
  }
  const body = normalizeLegacyBody(requestPath, res.status, parsed);
  return { method: "GET", path: requestPath, route, status: res.status, sha256: sha256OfCanonical(body), body };
}

interface PublicEntryRef {
  artifactKind: string;
  artifactKey: string | null;
  logicalKey: string;
  sourceVersionId: string | null;
  status: string;
  visibility: string | null;
}

function manifestEntries(body: unknown): PublicEntryRef[] {
  const entries = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as { entries?: unknown }).entries : undefined;
  if (!Array.isArray(entries)) return [];
  const out: PublicEntryRef[] = [];
  for (const e of entries) {
    if (e === null || typeof e !== "object") continue;
    const r = e as Record<string, unknown>;
    out.push({
      artifactKind: typeof r.artifactKind === "string" ? r.artifactKind : "",
      artifactKey: typeof r.artifactKey === "string" ? r.artifactKey : null,
      logicalKey: typeof r.logicalKey === "string" ? r.logicalKey : "",
      sourceVersionId: typeof r.sourceVersionId === "string" ? r.sourceVersionId : null,
      status: typeof r.status === "string" ? r.status : "",
      visibility: typeof r.visibility === "string" ? r.visibility : null,
    });
  }
  return out;
}

async function capture(config: Record<string, unknown>): Promise<void> {
  const baseUrl = requireString(config, "baseUrl").replace(/\/+$/, "");
  const out = typeof config.out === "string" && config.out !== "" ? path.resolve(config.out) : null;
  const callerSecret = typeof config.callerSecret === "string" ? config.callerSecret : W6_GOLDEN_CALLER_SECRET;

  const legacy = await captureLegacyOutputAt(baseUrl, { callerSecret });
  const authFailures = legacy.internalGame.filter((c) => c.status === 401 || c.status === 403);
  if (authFailures.length > 0) {
    refuse(`internal-game answered 401/403 for ${authFailures.length} of ${legacy.internalGame.length} cases (Stage-1 credential not accepted)`);
  }

  const manifest = await captureRoute(baseUrl, "/v1/content/manifest", "GET /v1/content/manifest");
  const entries = manifest.status === 200 ? manifestEntries(manifest.body) : [];
  const ready = entries.filter((e) => e.status === "READY" && e.visibility !== "secure");
  const artifactKeys = [...new Set(ready.map((e) => e.artifactKey).filter((k): k is string => k !== null))].sort();
  const artifacts: LegacyRouteCapture[] = [];
  for (const key of artifactKeys) {
    artifacts.push(await captureRoute(baseUrl, `/v1/content/artifacts/${encodeURIComponent(key)}`, "GET /v1/content/artifacts/:artifactKey"));
  }
  const versionIds = [
    ...new Set(ready.filter((e) => e.artifactKind === "ke_content_version").map((e) => e.sourceVersionId ?? e.logicalKey)),
  ].sort();
  const contentVersions: LegacyRouteCapture[] = [];
  for (const id of versionIds) {
    contentVersions.push(
      await captureRoute(baseUrl, `/v1/content/content-versions/${encodeURIComponent(id)}`, "GET /v1/content/content-versions/:contentVersionId"),
    );
  }
  const notFound: LegacyRouteCapture[] = [];
  for (const p of DELIVERY_NOT_FOUND_PATHS) {
    const route = p.startsWith("/v1/content/artifacts/") ? "GET /v1/content/artifacts/:artifactKey" : "GET /v1/content/content-versions/:contentVersionId";
    notFound.push(await captureRoute(baseUrl, p, route));
  }

  const document = {
    format: CAPTURE_FORMAT,
    legacy,
    delivery: { manifest, artifacts, contentVersions, notFound },
  };
  const text = keCanonicalJson(document);
  const sha256 = createHash("sha256").update(text, "utf8").digest("hex");
  if (out) {
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, text, "utf8");
  }
  emitResult({
    sha256,
    bytes: Buffer.byteLength(text, "utf8"),
    out,
    internalGameCases: legacy.internalGame.length,
    internalGameAuthFailures: authFailures.length,
    manifestStatus: manifest.status,
    publicArtifacts: artifacts.length,
    contentVersionLookups: contentVersions.length,
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// rollback
// ---------------------------------------------------------------------------------------------------------------------

async function rollback(config: Record<string, unknown>): Promise<void> {
  requireTsx();
  const root = requireGenerationsRoot(config);
  if (!existsSync(ROLLBACK_CLI)) refuse("services/content-api/src/delivery-generation-cli.ts is missing");
  const args = ["rollback"];
  if (config.to !== undefined) {
    if (typeof config.to !== "number" || !Number.isSafeInteger(config.to) || config.to < 0) refuse("to must be a generation sequence (integer >= 0)");
    args.push("--to", String(config.to));
  }
  const run = await runTsx(ROLLBACK_CLI, args, { ...osEnv(), CONTENT_GENERATIONS_DIR: root }, DEFAULT_ROLLBACK_TIMEOUT_MS);
  emitResult({ exitCode: run.exitCode });
}

// ---------------------------------------------------------------------------------------------------------------------
// materialize
// ---------------------------------------------------------------------------------------------------------------------

const MATERIALIZED_LINE = /^MATERIALIZED (\{.*\})\s*$/;

async function materialize(config: Record<string, unknown>): Promise<void> {
  requireTsx();
  const backboneUrl = requireString(config, "backboneUrl");
  const platformBaseUrl = requireString(config, "platformBaseUrl");
  const serviceSecret = requireString(config, "serviceSecret");
  const root = requireGenerationsRoot(config);
  const timeoutMs = positiveInt(config.timeoutMs, "timeoutMs", DEFAULT_MATERIALIZE_TIMEOUT_MS);
  if (!existsSync(MATERIALIZER_INDEX)) refuse("services/content-api/src/materializer-index.ts is missing");
  // the pinned invocation contract (§4 W6-M): exactly the four inputs, built only from this config
  const env = {
    ...osEnv(),
    PLATFORM_EVENT_BACKBONE_DATABASE_URL: backboneUrl,
    CONTENT_API_PLATFORM_BASE_URL: platformBaseUrl,
    CONTENT_API_PLATFORM_SERVICE_SECRET: serviceSecret,
    CONTENT_GENERATIONS_DIR: root,
  };
  const run = await runTsx(MATERIALIZER_INDEX, [], env, timeoutMs);
  let generationId: string | null = null;
  if (run.exitCode === 0) {
    for (const line of run.stdout) {
      const match = MATERIALIZED_LINE.exec(line.trim());
      if (!match) continue;
      const parsed = JSON.parse(match[1]!) as { generationId?: unknown };
      if (typeof parsed.generationId === "string") generationId = parsed.generationId;
    }
  }
  emitResult({ exitCode: run.exitCode, generationId });
}

// ---------------------------------------------------------------------------------------------------------------------
// parity (W6-X, R3 — additive)
// ---------------------------------------------------------------------------------------------------------------------

const DELIVERY_PARITY_LINE = /^DELIVERY_PARITY (\{.*\})\s*$/;

async function parity(config: Record<string, unknown>): Promise<void> {
  requireTsx();
  const backboneUrl = requireString(config, "backboneUrl");
  if (!/^postgres(ql)?:\/\//.test(backboneUrl)) refuse("backboneUrl must be a postgres:// or postgresql:// URL");
  const root = requireGenerationsRoot(config);
  const out = config.out === undefined ? DEFAULT_PARITY_OUT : path.resolve(requireString(config, "out"));
  const timeoutMs = positiveInt(config.timeoutMs, "timeoutMs", DEFAULT_PARITY_TIMEOUT_MS);
  if (!existsSync(PARITY_CLI)) refuse("scripts/content-delivery/run-delivery-parity.ts is missing");
  const args = ["--backbone-url", backboneUrl, "--generations-root", root, "--out", out];
  if (config.generation !== undefined) {
    const seq = config.generation;
    if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0 || seq > 999_999) refuse("generation must be a generation sequence (0..999999)");
    args.push("--generation", String(seq));
  }
  const run = await runTsx(PARITY_CLI, args, osEnv(), timeoutMs);
  let status: string | null = null;
  let findings: number | null = null;
  for (const line of run.stdout) {
    const match = DELIVERY_PARITY_LINE.exec(line.trim());
    if (!match) continue;
    const parsed = JSON.parse(match[1]!) as { status?: unknown; findings?: unknown };
    status = typeof parsed.status === "string" ? parsed.status : null;
    findings = typeof parsed.findings === "number" ? parsed.findings : null;
  }
  emitResult({ exitCode: run.exitCode, status, findings, out });
}

// ---------------------------------------------------------------------------------------------------------------------

const STEPS: Record<string, (config: Record<string, unknown>) => Promise<void>> = { serve, capture, rollback, materialize, parity };

async function main(): Promise<void> {
  const step = process.argv[2] ?? "";
  const run = STEPS[step];
  if (!run) refuse(`unknown step '${step}' (expected one of ${Object.keys(STEPS).join(", ")})`);
  let config: Record<string, unknown>;
  try {
    config = await readStdinJson();
  } catch (err) {
    refuse(`malformed stdin config: ${(err as Error).message}`);
  }
  await run(config);
}

main().then(
  () => {
    // one-shot steps end here (after the result line is flushed: a write callback runs after the earlier writes);
    // `serve` keeps its server (and interval) alive
    if (process.argv[2] !== "serve") process.stdout.write("", () => process.exit(0));
  },
  (err: unknown) => fail(err),
);
