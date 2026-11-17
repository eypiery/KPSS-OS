/**
 * W6-E (WAVE6_EXECUTION_BRIEF §4 W6-E; roadmap §M16 step 4 "keeps serving during an outage", content-api half) — the real
 * entry module runs as a CHILD PROCESS whose every database / platform variable points at a dead port
 * (`DATABASE_URL=postgres://127.0.0.1:1/x`, Spring / backbone URLs on dead ports, Supabase on a dead port): `/health/ready`
 * and all 75 public paths (2 health + 4 fixed + 5 subjects + 64 topics, the `content-api.test.ts` test-13 set) answer 200
 * from the baked generation, and `/v1/content/version` names the baked generation's id (served from the store, not from
 * study-content).
 *
 * The path list is derived independently from `@kpss/study-content` (allowed in a test), not from what the server serves.
 */

import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getCatalog, getPlayableLessons } from "@kpss/study-content";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadCurrentGeneration } from "../delivery/file-generation-store.js";
import { BAKED_GENERATIONS_DIR } from "../delivery/pointer.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const ENTRY = path.join(REPO_ROOT, "services/content-api/src/index.ts");

const DEAD_POSTGRES = "postgres://127.0.0.1:1/x";
const DEAD_HTTP = "http://127.0.0.1:1";

/** Every variable that could couple content-api to a database, Supabase or Spring is removed, then set dead. */
function outageEnv(): NodeJS.ProcessEnv {
  const env: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/DATABASE_URL|SUPABASE|JDBC|^KPSS_PLATFORM_|^CONTENT_API_PLATFORM_|^PLATFORM_|^CONTENT_GENERATION/.test(k)) continue;
    env[k] = v;
  }
  return {
    ...env,
    NODE_ENV: "test",
    CONTENT_API_PORT: "0",
    CONTENT_API_HOST: "127.0.0.1",
    // Core (KE lives in `public`) down
    DATABASE_URL: DEAD_POSTGRES,
    TEST_DATABASE_URL: DEAD_POSTGRES,
    // Spring platform (KE / QB authoring + backbone) down
    PLATFORM_EVENT_BACKBONE_DATABASE_URL: DEAD_POSTGRES,
    KNOWLEDGE_ENGINE_DATABASE_URL: DEAD_POSTGRES,
    QUESTION_BANK_DATABASE_URL: DEAD_POSTGRES,
    CONTENT_API_PLATFORM_BASE_URL: DEAD_HTTP,
    CONTENT_API_PLATFORM_SERVICE_SECRET: "w6e-outage-unused-secret",
    KPSS_PLATFORM_BASE_URL: DEAD_HTTP,
    // Supabase down
    NEXT_PUBLIC_SUPABASE_URL: DEAD_HTTP,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "w6e-outage-dead-anon",
    SUPABASE_SERVICE_ROLE: "w6e-outage-dead-role",
  };
}

function publicPaths(): string[] {
  const paths = ["/health/live", "/health/ready", "/v1/meta", "/v1/content/version", "/v1/content/catalog", "/v1/subjects"];
  for (const subject of getCatalog().subjects) paths.push(`/v1/subjects/${encodeURIComponent(subject.slug)}/topics`);
  for (const lesson of getPlayableLessons()) paths.push(`/v1/topics/${encodeURIComponent(lesson.topicSlug)}`);
  return paths;
}

describe("W6-E content-api keeps serving with every database / platform dependency dead (child process)", () => {
  let child: ChildProcess;
  let baseUrl: string;
  let output = "";

  beforeAll(async () => {
    child = spawn(process.execPath, ["--import", "tsx", ENTRY], { cwd: REPO_ROOT, env: outageEnv(), stdio: ["ignore", "pipe", "pipe"] });
    child.stdout!.setEncoding("utf8");
    child.stderr!.setEncoding("utf8");
    child.stderr!.on("data", (d: string) => (output += d));
    baseUrl = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`content-api did not start within 60 s:\n${output}`)), 60_000);
      child.stdout!.on("data", (d: string) => {
        output += d;
        const m = /"baseUrl":"(http:\/\/127\.0\.0\.1:\d+)"/.exec(output);
        if (m) {
          clearTimeout(timer);
          resolve(m[1]!);
        }
      });
      child.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`content-api exited early (${code}):\n${output}`));
      });
    });
  }, 90_000);

  afterAll(async () => {
    if (child && child.exitCode === null) {
      const exited = new Promise((r) => child.once("exit", r));
      child.kill();
      await exited;
    }
  });

  it("/health/ready and all 75 public paths answer 200 from the baked generation", async () => {
    const paths = publicPaths();
    expect(paths.length).toBe(6 + 5 + 64);
    const failures: string[] = [];
    for (const p of paths) {
      const started = Date.now();
      const res = await fetch(`${baseUrl}${p}`, { signal: AbortSignal.timeout(5_000) });
      await res.arrayBuffer();
      if (res.status !== 200) failures.push(`${p} → ${res.status}`);
      expect(Date.now() - started, p).toBeLessThan(5_000);
    }
    expect(failures).toEqual([]);
    const ready = (await (await fetch(`${baseUrl}/health/ready`)).json()) as { status: string; checks: Record<string, { status: string }> };
    expect(ready.status).toBe("ok");
    expect(ready.checks.catalog!.status).toBe("ok");
  });

  it("serves from the generation store: /v1/content/version names the baked generation's id", async () => {
    const { view } = await loadCurrentGeneration(BAKED_GENERATIONS_DIR);
    const version = (await (await fetch(`${baseUrl}/v1/content/version`)).json()) as { generationId?: string; revision?: string };
    expect(version.generationId).toBe(view.generationId);
    expect(version.revision).toBe(view.manifest.sources.studyContentRevision);
    expect(child.exitCode).toBeNull();
  });
});
