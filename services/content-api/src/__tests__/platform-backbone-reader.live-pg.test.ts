/**
 * W6-M — live PostgreSQL 17 lane for the content-delivery backbone reader (WAVE6_EXECUTION_BRIEF §4 W6-M "Live-PG17
 * lane", T12: PGlite is never used for cursor, late-commit or race proofs).
 *
 *   W6_LIVE_PG_REQUIRED=1 W6_CONTENT_DELIVERY_LIVE_PG_URL=<PG17 admin URL> \
 *     npx vitest run services/content-api/src/__tests__/platform-backbone-reader.live-pg.test.ts --reporter=json
 *
 * Default lane (`W6_LIVE_PG_REQUIRED` unset): the describe is SKIPPED and that skip is evidence of nothing. With
 * `W6_LIVE_PG_REQUIRED=1` a missing URL or an unreachable server FAILS in `beforeAll` (never a skip). The test creates
 * and drops its own scratch database; the table DDL is a copy of `PostgresEventBackbone.ensureSchema()`.
 */

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import postgres, { type Sql, type TransactionSql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadCurrentGeneration } from "../delivery/file-generation-store";
import { BAKED_GENERATIONS_DIR } from "../delivery/pointer";
import {
  BACKBONE_READER_APPLICATION_NAME,
  createPlatformBackboneReader,
  openBackboneConnection,
  pollBackbone,
  postgresBackboneQueryPort,
  BACKBONE_START_CURSOR,
} from "../materializer/platform-backbone-reader";

const REQUIRED = process.env.W6_LIVE_PG_REQUIRED === "1";
const ADMIN_URL = process.env.W6_CONTENT_DELIVERY_LIVE_PG_URL;

const KE_TYPE = "knowledge_engine.content_version.published";
const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const eid = (n: number) => uuid("e0000000", n);

function keEnvelope(eventId: string, n: number) {
  const artifactId = uuid("0000000b", n);
  return {
    eventId,
    type: KE_TYPE,
    version: "1.0.0",
    occurredAt: "2026-11-18T00:00:00.000Z",
    traceId: "w6m-live",
    producer: "platform-knowledge-engine",
    payload: {
      contentVersionId: uuid("00000060", n),
      artifactKind: "block",
      artifactId,
      publishSequence: 1,
      legacySemver: "1.0.0",
      contentHash: n.toString(16).padStart(64, "0"),
      origin: "MIGRATION_BASELINE",
      publishedAt: "2026-11-18T00:00:00.000000Z",
      publishedAtSource: "MIGRATION_TIME",
    },
    correlationId: "w6m-live",
    causationId: null,
    aggregateType: "knowledge_engine_artifact",
    aggregateId: artifactId,
    aggregateVersion: 1,
  };
}

function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

describe.skipIf(!REQUIRED)("W6-M platform backbone reader — live PostgreSQL 17 lane", () => {
  const database = `w6m_backbone_${randomBytes(4).toString("hex")}`;
  let admin: Sql;
  let db: Sql;
  let dbUrl: string;

  beforeAll(async () => {
    if (!ADMIN_URL) throw new Error("W6_LIVE_PG_REQUIRED=1 but W6_CONTENT_DELIVERY_LIVE_PG_URL is not set");
    admin = postgres(ADMIN_URL, { max: 1, onnotice: () => undefined, connect_timeout: 10 });
    const [{ version }] = await admin<{ version: string }[]>`SELECT current_setting('server_version') AS version`;
    expect(Number(version.split(".")[0])).toBeGreaterThanOrEqual(17);
    await admin.unsafe(`CREATE DATABASE ${database}`);
    dbUrl = withDatabase(ADMIN_URL, database);
    db = postgres(dbUrl, { max: 4, onnotice: () => undefined });
    await db`
      CREATE TABLE platform_event_backbone (
        event_id           UUID PRIMARY KEY,
        event_type         TEXT NOT NULL,
        canonical_envelope TEXT NOT NULL,
        envelope           JSONB NOT NULL,
        published_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        append_xid         xid8 NOT NULL DEFAULT pg_current_xact_id()
      )`;
    await db`CREATE INDEX ON platform_event_backbone (event_type, append_xid, event_id)`;
  });

  afterAll(async () => {
    await db?.end({ timeout: 2 });
    if (admin) {
      await admin.unsafe(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
      await admin.end({ timeout: 2 });
    }
  });

  beforeEach(async () => {
    await db`TRUNCATE platform_event_backbone`;
  });

  // canonical_envelope holds a deliberately NON-envelope text: a reader of that column would fail validation (R1-6(b))
  const insert = (sql: Sql | TransactionSql, n: number) =>
    sql`INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
        VALUES (${eid(n)}::uuid, ${KE_TYPE}, ${'{"not":"the wire form"}'}, ${JSON.stringify(keEnvelope(eid(n), n))}::text::jsonb)`;

  it("never skips a late-committing lower append_xid", async () => {
    const early = await db.reserve();
    const reader = createPlatformBackboneReader(dbUrl);
    try {
      await early`BEGIN`;
      await insert(early, 1); // lower xid, still in flight
      await insert(db, 2); // higher xid, committed first
      const [lower] = await early<{ x: string }[]>`SELECT append_xid::text AS x FROM platform_event_backbone WHERE event_id = ${eid(1)}::uuid`;
      const [higher] = await db<{ x: string }[]>`SELECT append_xid::text AS x FROM platform_event_backbone WHERE event_id = ${eid(2)}::uuid`;
      expect(BigInt(lower!.x) < BigInt(higher!.x)).toBe(true);

      const whileRunning = await reader.readSince(null);
      expect(whileRunning.events).toEqual([]); // the committed higher xid is NOT read ahead of the running lower one
      expect(await reader.backlog(KE_TYPE, null)).toBe(1); // backlog has no horizon (the uncommitted row is invisible)

      await early`COMMIT`;
      const afterCommit = await reader.readSince(whileRunning.cursors);
      expect(afterCommit.events.map((e) => e.eventId)).toEqual([eid(1), eid(2)]);
      expect(afterCommit.events.map((e) => e.appendXid)).toEqual([lower!.x, higher!.x]);
    } finally {
      early.release();
      await reader.close();
    }
  });

  it("pages three rows sharing one append_xid by event_id (same-xid continuation, whole transactions)", async () => {
    await db.begin(async (tx) => {
      for (const n of [13, 11, 12]) await insert(tx, n);
    });
    await insert(db, 14);
    const port = postgresBackboneQueryPort(db);
    const page = await pollBackbone(port, KE_TYPE, BACKBONE_START_CURSOR, 2);
    expect(page.map((r) => r.eventId)).toEqual([eid(11), eid(12), eid(13)]);
    expect(new Set(page.map((r) => r.appendXid)).size).toBe(1);

    const rest = await pollBackbone(port, KE_TYPE, { appendXid: page[0]!.appendXid, eventId: eid(11) }, 2);
    expect(rest.map((r) => r.eventId)).toEqual([eid(12), eid(13)]);
    const last = await pollBackbone(port, KE_TYPE, { appendXid: page[2]!.appendXid, eventId: eid(13) });
    expect(last.map((r) => r.eventId)).toEqual([eid(14)]);
  });

  it("replay writes nothing new and the reader's own connection is read-only", async () => {
    for (const n of [21, 22, 23]) await insert(db, n);
    const reader = createPlatformBackboneReader(db);
    const first = await reader.readSince(null);
    expect(first.events.map((e) => e.eventId)).toEqual([eid(21), eid(22), eid(23)]);
    expect(first.events.every((e) => e.envelope.type === KE_TYPE)).toBe(true); // validated from the `envelope` column
    const again = await reader.readSince(null);
    expect(again.events.map((e) => e.eventId)).toEqual(first.events.map((e) => e.eventId));
    expect((await reader.readSince(first.cursors)).events).toEqual([]);
    const [{ n }] = await db<{ n: string }[]>`SELECT count(*)::text AS n FROM platform_event_backbone`;
    expect(n).toBe("3");

    const own = openBackboneConnection(dbUrl);
    try {
      const [{ ro, app }] = await own<{ ro: string; app: string }[]>`SELECT current_setting('default_transaction_read_only') AS ro, current_setting('application_name') AS app`;
      expect(ro).toBe("on");
      expect(app).toBe(BACKBONE_READER_APPLICATION_NAME);
      await expect(insert(own, 99)).rejects.toThrow(/read-only/);
    } finally {
      await own.end({ timeout: 2 });
    }
  });

  it("the real entry module drains this backbone through a credentialed owner route: exit 0 + one MATERIALIZED line, then exit 2", async () => {
    const repoRoot = path.resolve(__dirname, "../../../..");
    const read = (name: string) => JSON.parse(fs.readFileSync(path.join(repoRoot, "contracts/conformance", name), "utf8"));
    const concept = read("knowledge-engine.get-content-version-delivery.v1.golden.json").vectors.find((v: { name: string }) => v.name === "concept-verbatim").response;
    const question = read("question-bank.get-learner-question-artifact.v1.golden.json").vectors.find((v: { name: string }) => v.name === "baseline-after-answer-correct-1");
    const secret = `w6m-live-${randomBytes(8).toString("hex")}`;
    const keEvent = {
      eventId: eid(31),
      type: KE_TYPE,
      version: "1.0.0",
      occurredAt: "2026-11-18T00:00:00.000Z",
      traceId: "w6m-live",
      producer: "platform-knowledge-engine",
      payload: {
        contentVersionId: concept.contentVersionId,
        artifactKind: "concept",
        artifactId: concept.artifactId,
        publishSequence: 1,
        legacySemver: null,
        contentHash: concept.contentHash,
        origin: "MIGRATION_BASELINE",
        publishedAt: "2026-11-18T00:00:00.000000Z",
        publishedAtSource: "MIGRATION_TIME",
      },
      correlationId: "w6m-live",
      causationId: null,
      aggregateType: "knowledge_engine_artifact",
      aggregateId: concept.artifactId,
      aggregateVersion: 1,
    };
    const r = question.response;
    const qbEvent = {
      eventId: eid(32),
      type: "question_bank.question_version.published",
      version: "1.0.0",
      occurredAt: "2026-11-18T00:00:00.000Z",
      traceId: "w6m-live",
      producer: "platform-question-bank",
      payload: {
        questionVersionId: r.questionVersionId,
        questionId: r.questionId,
        publishSequence: 1,
        origin: "MIGRATION_BASELINE",
        subject: r.artifact.subject,
        difficulty: r.artifact.difficulty,
        conceptIds: r.artifact.conceptIds,
        optionIds: r.artifact.options.map((o: { id: string }) => o.id),
        examMappings: [],
        rationaleReleasePolicy: r.rationaleReleasePolicy,
        contentHash: r.contentHash,
        publishedAt: "2026-11-18T00:00:00.000000Z",
      },
      correlationId: "w6m-live",
      causationId: null,
      aggregateType: "question_bank_question",
      aggregateId: r.questionId,
      aggregateVersion: 1,
    };
    for (const e of [keEvent, qbEvent]) {
      await db`INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
               VALUES (${e.eventId}::uuid, ${e.type}, ${"{}"}, ${JSON.stringify(e)}::text::jsonb)`;
    }

    // a stand-in for the two OFF-by-default Spring routes: only `content-api` with the right credential gets 200
    const seen: string[] = [];
    const server = http.createServer((req, res) => {
      seen.push(`${req.method} ${req.url} ${String(req.headers["x-service-caller"])}`);
      const authorized = req.headers["x-service-caller"] === "content-api" && req.headers["x-service-auth"] === secret;
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(JSON.stringify(body));
      };
      if (!authorized) return send(403, { code: "FORBIDDEN", message: "Access denied" });
      if (req.url === `/v1/internal/knowledge-engine/content-versions/${concept.contentVersionId}/delivery`) return send(200, concept);
      if (req.url === `/v1/internal/question-bank/question-versions/${r.questionVersionId}/learner-artifact`) return send(200, r);
      return send(404, { code: "NOT_FOUND", message: "not found" });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "w6m-live-cli-"));
    fs.cpSync(BAKED_GENERATIONS_DIR, root, { recursive: true });

    const runCli = () =>
      new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
        const child = spawn(process.execPath, [path.join(repoRoot, "node_modules/tsx/dist/cli.mjs"), path.join(repoRoot, "services/content-api/src/materializer-index.ts")], {
          cwd: repoRoot,
          env: <NodeJS.ProcessEnv>(<unknown>{
            PATH: process.env.PATH,
            SystemRoot: process.env.SystemRoot,
            PLATFORM_EVENT_BACKBONE_DATABASE_URL: dbUrl,
            CONTENT_API_PLATFORM_BASE_URL: baseUrl,
            CONTENT_API_PLATFORM_SERVICE_SECRET: secret,
            CONTENT_GENERATIONS_DIR: root,
          }),
        });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (d) => (stdout += String(d)));
        child.stderr.on("data", (d) => (stderr += String(d)));
        child.on("error", reject);
        child.on("close", (code) => resolve({ code, stdout, stderr }));
      });

    try {
      const first = await runCli();
      expect(first.code, first.stderr).toBe(0);
      const lines = first.stdout.split(/\r?\n/).filter((l) => l.length > 0);
      expect(lines).toHaveLength(1);
      const match = /^MATERIALIZED (\{.*\})$/.exec(lines[0]!);
      expect(match).not.toBeNull();
      const { generationId } = JSON.parse(match![1]!) as { generationId: string };
      expect(first.stderr).not.toContain(secret);
      const { view } = await loadCurrentGeneration(root);
      expect(view.generationId).toBe(generationId);
      expect(view.resolve("ke_content_version", concept.contentVersionId)?.entry.visibility).toBe("public");
      expect(view.resolve("learner_question", r.questionVersionId)?.entry.visibility).toBe("secure");
      expect(seen.every((s) => s.endsWith(" content-api"))).toBe(true);

      const second = await runCli();
      expect(second.code, second.stderr).toBe(2);
      expect(second.stdout).toBe("");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(root, { recursive: true, force: true });
    }
  }, 120_000);
});
