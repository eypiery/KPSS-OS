/**
 * W6-X0 (WAVE6_EXECUTION_BRIEF §4 "W6-X0") — the content-delivery outage driver
 * (`src/test/__tests__/cross-runtime/w6-content-delivery-driver.ts`) exercised as the Spring harness runs it: a child
 * process (`node node_modules/tsx/dist/cli.mjs <driver> <step>`, config on stdin, `XRT-READY` / `XRT-RESULT` lines).
 *
 * Against a TEMP COPY of the committed g0 plus a synthetic g1 written with W6-A's generation writer (g0's entries carried
 * forward + one `ke_content_version` entry whose body is the W6-C golden response):
 *   serve → capture A → repoint to g1 (observed by the poller within 10 s at pollMs 200) → capture → rollback (CLI) →
 *   capture ≡ A byte for byte (incl. a delivery 404 sample captured twice), pointer `pinned`;
 *   `materialize` without a backbone URL refuses (own refusal, non-zero); against the pinned root it runs and reports
 *   M's exit 4;
 *   `serve` with `coupleToAuthoring` on a closed port: the coupled route answers non-200 while every legacy route stays
 *   200; without the flag the coupled route is 404;
 *   `serve` on a removed root still prints XRT-READY and readiness answers 503;
 *   `capture` records zero 401/403 in the internal-game section, and refuses when the credential is not accepted.
 *
 * Fails (never skips) without tsx: a missing prerequisite throws in `beforeAll`.
 */

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadCurrentGeneration } from "../../services/content-api/src/delivery/file-generation-store";
import { GenerationBuilder, switchPointer, type SealedGeneration } from "../../services/content-api/src/delivery/generation-writer";
import type { DeliveryManifestEntry } from "../../services/content-api/src/delivery/model";
import { BAKED_GENERATIONS_DIR, readPointer } from "../../services/content-api/src/delivery/pointer";

const REPO_ROOT = path.resolve(__dirname, "../..");
const TSX_CLI = path.join(REPO_ROOT, "node_modules", "tsx", "dist", "cli.mjs");
const DRIVER = path.join(REPO_ROOT, "src", "test", "__tests__", "cross-runtime", "w6-content-delivery-driver.ts");
const KE_DELIVERY_GOLDEN = path.join(REPO_ROOT, "contracts", "conformance", "knowledge-engine.get-content-version-delivery.v1.golden.json");
const COUPLED_ROUTE = "/v1/w6-coupled/catalog";
const STEP_TIMEOUT_MS = 180_000;
const POLL_BOUND_MS = 10_000;

interface StepRun {
  code: number | null;
  result: Record<string, unknown> | null;
  stderr: string;
}

/** Runs one one-shot driver step as the Spring side does and returns its exit code and parsed XRT-RESULT. */
function runStep(step: string, config: unknown): Promise<StepRun> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [TSX_CLI, DRIVER, step], {
      cwd: REPO_ROOT,
      env: { ...process.env, NODE_ENV: "test" },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (c: string) => (stdout += c));
    child.stderr.setEncoding("utf8").on("data", (c: string) => (stderr += c));
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`driver step ${step} timed out\n${stderr}`));
    }, STEP_TIMEOUT_MS);
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      const lines = stdout.split(/\r?\n/).filter((l) => l.startsWith("XRT-RESULT "));
      if (lines.length > 1) reject(new Error(`driver step ${step} printed ${lines.length} result lines`));
      const result = lines.length === 1 ? (JSON.parse(lines[0]!.slice("XRT-RESULT ".length)) as Record<string, unknown>) : null;
      resolve({ code, result, stderr });
    });
    child.stdin.end(JSON.stringify(config));
  });
}

interface Served {
  baseUrl: string;
  child: ChildProcess;
  stop(): Promise<void>;
}

const serving: Served[] = [];

/** Starts the long-running `serve` step and waits for its XRT-READY line. */
function startServe(config: unknown): Promise<Served> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [TSX_CLI, DRIVER, "serve"], {
      cwd: REPO_ROOT,
      env: { ...process.env, NODE_ENV: "test" },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    let ready = false;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`serve never became ready\n${stderr}`));
    }, 90_000);
    child.stderr.setEncoding("utf8").on("data", (c: string) => (stderr += c));
    child.stdout.setEncoding("utf8").on("data", (c: string) => {
      stdout += c;
      if (ready) return;
      const line = stdout.split(/\r?\n/).find((l) => l.startsWith("XRT-READY "));
      if (!line) return;
      ready = true;
      clearTimeout(timer);
      const info = JSON.parse(line.slice("XRT-READY ".length)) as { baseUrl?: unknown };
      if (typeof info.baseUrl !== "string") {
        reject(new Error(`XRT-READY without baseUrl: ${line}`));
        return;
      }
      const served: Served = {
        baseUrl: info.baseUrl,
        child,
        stop: () =>
          new Promise<void>((done) => {
            if (child.exitCode !== null || child.signalCode !== null) return done();
            child.once("close", () => done());
            child.kill("SIGKILL");
          }),
      };
      serving.push(served);
      resolve(served);
    });
    child.on("close", (code) => {
      if (!ready) {
        clearTimeout(timer);
        reject(new Error(`serve exited (${code}) before ready\n${stderr}`));
      }
    });
    child.stdin.end(JSON.stringify(config));
  });
}

async function getJson(url: string): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url);
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // keep text
  }
  return { status: res.status, body };
}

async function servedGenerationId(baseUrl: string): Promise<string | null> {
  const { status, body } = await getJson(`${baseUrl}/v1/content/version`);
  if (status !== 200 || body === null || typeof body !== "object") return null;
  const id = (body as { generationId?: unknown }).generationId;
  return typeof id === "string" ? id : null;
}

async function awaitGeneration(baseUrl: string, expected: string): Promise<number> {
  const t0 = Date.now();
  for (;;) {
    if ((await servedGenerationId(baseUrl)) === expected) return Date.now() - t0;
    if (Date.now() - t0 > POLL_BOUND_MS) throw new Error(`content-api did not switch to ${expected} within ${POLL_BOUND_MS} ms`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function closedPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      const port = typeof address === "object" && address ? address.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

/** Writes g1 = g0's entries carried forward + one synthetic `ke_content_version` (the W6-C golden response) — not switched. */
async function writeSyntheticG1(root: string): Promise<SealedGeneration> {
  const { pointer, view } = await loadCurrentGeneration(root);
  const golden = JSON.parse(await readFile(KE_DELIVERY_GOLDEN, "utf8")) as { vectors: Array<{ response: Record<string, unknown> }> };
  const response = golden.vectors[0]!.response;
  const builder = await GenerationBuilder.begin(root, pointer.generationSequence + 1);
  try {
    const entries: DeliveryManifestEntry[] = [];
    for (const e of view.manifest.entries) {
      if (e.artifactKey !== null) {
        const artifact = view.getArtifact(e.artifactKey);
        if (!artifact) throw new Error(`g0 artifact ${e.artifactKey} not servable`);
        await builder.putCanonical(e.visibility, artifact.canonicalText, e.artifactKey);
      }
      entries.push({ ...e });
    }
    const put = await builder.putArtifact("public", response);
    entries.push({
      artifactKind: "ke_content_version",
      logicalKey: String(response.contentVersionId),
      visibility: "public",
      artifactKey: put.artifactKey,
      sourceVersionId: String(response.contentVersionId),
      sourcePublishSequence: Number(response.publishSequence),
      sourceContentHash: String(response.contentHash),
      projectionVersion: "ke-delivery-v1",
      status: "READY",
      heldReason: null,
    });
    return await builder.seal({
      parentManifestKey: pointer.manifestKey,
      createdAt: new Date().toISOString(),
      origin: "MATERIALIZED",
      sources: { studyContentRevision: view.manifest.sources.studyContentRevision, backbone: null },
      entries,
    });
  } catch (err) {
    await builder.abort();
    throw err;
  }
}

describe("W6-X0 content-delivery driver (serve / capture / rollback / materialize)", () => {
  let work: string;
  let root: string;
  let g0Id: string;
  let g1: SealedGeneration;
  let main: Served;

  beforeAll(async () => {
    if (!existsSync(TSX_CLI)) throw new Error("tsx is missing (node_modules/tsx/dist/cli.mjs): run `npm ci` — this proof never skips");
    if (!existsSync(DRIVER)) throw new Error(`driver missing: ${DRIVER}`);
    work = await mkdtemp(path.join(os.tmpdir(), "w6-x0-driver-"));
    root = path.join(work, "generations");
    await cp(BAKED_GENERATIONS_DIR, root, { recursive: true });
    g0Id = (await loadCurrentGeneration(root)).view.generationId;
    g1 = await writeSyntheticG1(root);
    main = await startServe({ generationsRoot: root, pollMs: 200 });
  }, 180_000);

  afterAll(async () => {
    await Promise.all(serving.map((s) => s.stop()));
    if (work) await rm(work, { recursive: true, force: true });
  }, 60_000);

  it(
    "serve → capture A → repoint to g1 → capture → rollback → capture ≡ A byte for byte; the pointer is pinned",
    async () => {
      expect(await servedGenerationId(main.baseUrl)).toBe(g0Id);
      const outA = path.join(work, "capture-a.json");
      const a = await runStep("capture", { baseUrl: main.baseUrl, out: outA });
      expect(a.code, a.stderr).toBe(0);
      expect(a.result?.internalGameAuthFailures).toBe(0);
      expect(a.result?.internalGameCases).toBeGreaterThan(0);
      expect(a.result?.manifestStatus).toBe(200);
      expect(a.result?.publicArtifacts).toBeGreaterThan(0);
      const bytesA = await readFile(outA, "utf8");

      // the capture holds the delivery 404 samples, normalized (no per-request id or clock)
      const docA = JSON.parse(bytesA) as { delivery: { notFound: Array<{ status: number; body: { error?: Record<string, unknown> } }> } };
      expect(docA.delivery.notFound.length).toBeGreaterThan(0);
      for (const sample of docA.delivery.notFound) {
        expect(sample.status).toBe(404);
        expect(sample.body.error).toBeDefined();
        expect(sample.body.error).not.toHaveProperty("requestId");
        expect(sample.body.error).not.toHaveProperty("timestamp");
      }

      await switchPointer(root, g1, { reason: "w6-x0 driver test: synthetic g1" });
      const tookMs = await awaitGeneration(main.baseUrl, g1.generationId);
      expect(tookMs).toBeLessThanOrEqual(POLL_BOUND_MS);
      const outG1 = path.join(work, "capture-g1.json");
      const c1 = await runStep("capture", { baseUrl: main.baseUrl, out: outG1 });
      expect(c1.code, c1.stderr).toBe(0);
      expect(c1.result?.sha256).not.toBe(a.result?.sha256);
      expect(c1.result?.contentVersionLookups).toBe(1);

      const rb = await runStep("rollback", { generationsRoot: root });
      expect(rb.code, rb.stderr).toBe(0);
      expect(rb.result).toEqual({ exitCode: 0 });
      const pointer = await readPointer(root);
      expect(pointer.pinned).toBe(true);
      expect(pointer.generationSequence).toBe(0);
      await awaitGeneration(main.baseUrl, g0Id);

      const outC = path.join(work, "capture-c.json");
      const c = await runStep("capture", { baseUrl: main.baseUrl, out: outC });
      expect(c.code, c.stderr).toBe(0);
      expect(c.result?.sha256).toBe(a.result?.sha256);
      expect(await readFile(outC, "utf8")).toBe(bytesA);
    },
    STEP_TIMEOUT_MS * 3,
  );

  it(
    "materialize: no backbone URL is the driver's own refusal; against the pinned root M runs and reports exit 4",
    async () => {
      const refused = await runStep("materialize", {
        platformBaseUrl: "http://127.0.0.1:1",
        serviceSecret: "w6-x0-synthetic-secret",
        generationsRoot: root,
      });
      expect(refused.code).not.toBe(0);
      expect(refused.result).toBeNull();
      expect(refused.stderr).toContain("backboneUrl");

      // the previous test left the root pinned by the rollback
      expect((await readPointer(root)).pinned).toBe(true);
      const pinned = await runStep("materialize", {
        backboneUrl: "postgres://w6:w6@127.0.0.1:1/w6_dead_backbone",
        platformBaseUrl: "http://127.0.0.1:1",
        serviceSecret: "w6-x0-synthetic-secret",
        generationsRoot: root,
      });
      expect(pinned.code, pinned.stderr).toBe(0);
      expect(pinned.result).toEqual({ exitCode: 4, generationId: null });
    },
    STEP_TIMEOUT_MS,
  );

  it(
    "serve with coupleToAuthoring on a closed port: the coupled route fails, every legacy route stays 200; without the flag it is 404",
    async () => {
      const port = await closedPort();
      const coupled = await startServe({
        generationsRoot: root,
        pollMs: 200,
        coupleToAuthoring: { authoringUrl: `postgres://w6:w6@127.0.0.1:${port}/w6_authoring` },
      });
      const route = await getJson(`${coupled.baseUrl}${COUPLED_ROUTE}`);
      expect(route.status).not.toBe(200);
      expect(route.status).toBe(503);

      const cap = await runStep("capture", { baseUrl: coupled.baseUrl, out: path.join(work, "capture-coupled.json") });
      expect(cap.code, cap.stderr).toBe(0);
      const doc = JSON.parse(await readFile(path.join(work, "capture-coupled.json"), "utf8")) as {
        legacy: { public: Array<{ path: string; status: number }> };
      };
      // meta, version, catalog, subjects + 5 subject topic lists + 64 topics (the two health routes are checked below)
      expect(doc.legacy.public.length).toBe(4 + 5 + 64);
      for (const r of doc.legacy.public) expect(r.status, r.path).toBe(200);
      expect((await getJson(`${coupled.baseUrl}/health/live`)).status).toBe(200);
      expect((await getJson(`${coupled.baseUrl}/health/ready`)).status).toBe(200);

      expect((await getJson(`${main.baseUrl}${COUPLED_ROUTE}`)).status).toBe(404);
      await coupled.stop();
    },
    STEP_TIMEOUT_MS,
  );

  it(
    "serve on a removed root still prints XRT-READY and readiness answers 503 (never an empty catalog)",
    async () => {
      const gone = path.join(work, "removed-root");
      const served = await startServe({ generationsRoot: gone });
      const ready = await getJson(`${served.baseUrl}/health/ready`);
      expect(ready.status).toBe(503);
      expect((await getJson(`${served.baseUrl}/v1/content/catalog`)).status).not.toBe(200);
      await served.stop();
    },
    STEP_TIMEOUT_MS,
  );

  it(
    "capture refuses when the internal-game credential is not accepted (401/403 is never a captured output)",
    async () => {
      const bad = await runStep("capture", { baseUrl: main.baseUrl, callerSecret: "w6-x0-not-the-registered-credential" });
      expect(bad.code).not.toBe(0);
      expect(bad.result).toBeNull();
      expect(bad.stderr).toContain("401/403");
    },
    STEP_TIMEOUT_MS,
  );

  it("refuses a malformed serve config and an unknown step (own refusals, non-zero)", async () => {
    const malformed = await runStep("serve", { generationsRoot: root, pollMs: -1 });
    expect(malformed.code).not.toBe(0);
    const unknown = await runStep("no-such-step", {});
    expect(unknown.code).not.toBe(0);
    const missingRoot = await runStep("rollback", { generationsRoot: path.join(work, "nope") });
    expect(missingRoot.code).not.toBe(0);
  }, STEP_TIMEOUT_MS);
});
