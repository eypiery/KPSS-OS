/**
 * W8-X — the NODE half of the cross-runtime Planner shadow e2e (WAVE8_EXECUTION_BRIEF §4 W8-X): every Node owner as its
 * REAL HTTP app over its REAL schema on the driver's disposable PostgreSQL 17 container (databases created here, URLs
 * by argument only — never from `process.env`):
 *
 *  - planner-api (the legacy Planner writer) with its production repository wiring (`createPlannerApp({dbClient,
 *    repository: new PostgresPlannerRepository(plannerSql)})`: W8-P's facts + W8-B's baseline source), a Stage-1
 *    caller registry for `core`, `read-api` and `platform-planner`, `MockPlannerClock` and `InMemoryPlannerProgressProvider`,
 *    and user tokens through the test verifier;
 *  - the EXISTING Node relay (`relayDrainOnce`) into the Node `event_backbone.messages`;
 *  - W8-T's platform relay (`platformRelayDrainOnce`) into the Spring-provisioned `platform_event_backbone` (when enabled);
 *  - read-api: the worker runtime (`composeReadApiRuntime`: consume + the per-source bootstrap duties) over L4 + the Node
 *    backbone, with the REAL Spring platform as its platform source (eligibility + migrated baseline), and the REAL read
 *    server (`GET /v1/internal/learner-home`, caller `core`);
 *  - progress-api, exams-api and analytics-api as real (empty) owners, because the read-api runtime binds all five sources.
 */

import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { HEADER_CORRELATION_ID } from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders, type HttpServer } from "@kpss/service-core";
import { localOnly } from "../cross-runtime/core-db";
// --- planner-api ---
import { createPlannerApp, type PlannerAppInstance } from "../../../../services/planner-api/src/app.js";
import { runPlannerMigrations } from "../../../../services/planner-api/src/db/migrate.js";
import { PostgresPlannerRepository } from "../../../../services/planner-api/src/adapters/postgres-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../../../../services/planner-api/src/adapters/providers.js";
import { MockPlannerClock } from "../../../../services/planner-api/src/domain/clock.js";
import { runEventBackboneMigrations } from "../../../../services/planner-api/src/events/backbone-migrate.js";
import { relayDrainOnce as plannerRelayDrainOnce } from "../../../../services/planner-api/src/events/outbox-relay.js";
import { PostgresEventBackbone as PlannerBackbone } from "../../../../services/planner-api/src/events/postgres-event-backbone.js";
import {
  assertPlatformBackboneProvisioned,
  platformRelayDrainOnce,
  type PlatformRelayDrainResult,
} from "../../../../services/planner-api/src/events/platform-outbox-relay.js";
// --- progress / exams / analytics (empty owners the read-api runtime binds) ---
import { runProgressMigrations } from "../../../../services/progress-api/src/db/migrate.js";
import { createProgressApp, type ProgressAppInstance } from "../../../../services/progress-api/src/app.js";
import { runExamsMigrations } from "../../../../services/exams-api/src/db/migrate.js";
import { PostgresExamsRepository } from "../../../../services/exams-api/src/adapters/postgres-exams-repository.js";
import { createExamsApp, type ExamsAppInstance } from "../../../../services/exams-api/src/app.js";
import { runAnalyticsMigrations } from "../../../../services/analytics-api/src/db/migrate.js";
import { PostgresInsightsRepository } from "../../../../services/analytics-api/src/adapters/postgres-insights-repository.js";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../../../../services/analytics-api/src/app.js";
// --- read-api ---
import { runReadApiMigrations } from "../../../../services/read-api/src/db/migrate.js";
import { composeReadApiRuntime, type ReadApiRuntime } from "../../../../services/read-api/src/runtime/composition.js";
import { createReadApiServer } from "../../../../services/read-api/src/server/read-api-server.js";

/** Synthetic Stage-1 credentials of the Node owners (never real secrets). */
export const NODE_CREDENTIALS = {
  coreToPlanner: "synthetic-w8x-core-to-planner-credential",
  readApiToProgress: "synthetic-w8x-read-api-to-progress-credential",
  readApiToPlanner: "synthetic-w8x-read-api-to-planner-credential",
  readApiToExams: "synthetic-w8x-read-api-to-exams-credential",
  readApiToAnalytics: "synthetic-w8x-read-api-to-analytics-credential",
  coreToReadApi: "synthetic-w8x-core-to-read-api-credential",
} as const;

const SOURCE_CONFIG = { timeoutMs: 10_000, maxAttempts: 1 };

export interface NodeStackOptions {
  /** postgres:// admin URL of the driver container (CREATE DATABASE allowed). */
  readonly adminUrl: string;
  /** postgres:// URL of the Spring-provisioned platform backbone database (omit for a relay-disabled control stack). */
  readonly platformBackboneUrl?: string;
  /** The fixed loopback base URL of the running Spring platform (read-api's platform source). */
  readonly springBaseUrl: string;
  /** read-api's Stage-1 credential towards Spring. */
  readonly readApiToPlatformCredential: string;
  /** `platform-planner`'s Stage-1 credential towards planner-api's baseline route. */
  readonly platformPlannerCredential: string;
  /** The initial Europe/Istanbul calendar date the MockPlannerClock is pinned to. */
  readonly today: string;
  /** The fixed clock instant passed to read-api's HTTP server for deterministic `learner-home` composition. */
  readonly readApiNow: Date;
  /** Database name prefix (e.g. `w8x` or `w8x_ctrl`). */
  readonly prefix?: string;
}

function withDatabase(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

export class NodeStack {
  readonly verifier = new TestTokenVerifier();
  private readonly pools: postgres.Sql[] = [];
  private readonly closers: (() => Promise<unknown>)[] = [];

  plannerSql!: postgres.Sql;
  backboneSql!: postgres.Sql;
  platformSql?: postgres.Sql;
  l4Sql!: postgres.Sql;
  plannerDatabaseUrl = "";
  nodeBackboneDatabaseUrl = "";
  clock!: MockPlannerClock;
  progressProvider!: InMemoryPlannerProgressProvider;
  planner!: PlannerAppInstance;
  progress!: ProgressAppInstance;
  exams!: ExamsAppInstance;
  analytics!: AnalyticsAppInstance;
  readServer!: HttpServer;
  rt!: ReadApiRuntime;
  plannerBaseUrl = "";
  readApiBaseUrl = "";
  /** Every database this stack created (dropped by the container going away). */
  readonly databases: string[] = [];
  private correlationSeq = 0;

  private constructor(private readonly options: NodeStackOptions) {}

  static async start(options: NodeStackOptions): Promise<NodeStack> {
    const stack = new NodeStack(options);
    try {
      await stack.boot();
    } catch (err) {
      await stack.close();
      throw err;
    }
    return stack;
  }

  private async database(prefix: string, migrate: (sql: postgres.Sql) => Promise<void>, max = 4): Promise<{ sql: postgres.Sql; url: string }> {
    const name = `${prefix}_${randomBytes(4).toString("hex")}`;
    const admin = postgres(localOnly(this.options.adminUrl), { max: 1, onnotice: () => undefined });
    try {
      await admin.unsafe(`CREATE DATABASE ${name}`);
    } finally {
      await admin.end({ timeout: 2 });
    }
    this.databases.push(name);
    const url = withDatabase(this.options.adminUrl, name);
    const sql = this.pool(url, max);
    await migrate(sql);
    return { sql, url };
  }

  private pool(url: string, max: number): postgres.Sql {
    const sql = postgres(localOnly(url), { max, idle_timeout: 5, onnotice: () => undefined, connect_timeout: 10 });
    this.pools.push(sql);
    return sql;
  }

  private async boot(): Promise<void> {
    const o = this.options;
    const tag = o.prefix ?? "w8x";
    const plDb = await this.database(`${tag}_planner`, runPlannerMigrations, 6);
    this.plannerSql = plDb.sql;
    this.plannerDatabaseUrl = plDb.url;

    const bbDb = await this.database(`${tag}_node_backbone`, runEventBackboneMigrations, 4);
    this.backboneSql = bbDb.sql;
    this.nodeBackboneDatabaseUrl = bbDb.url;

    this.l4Sql = (await this.database(`${tag}_read_l4`, runReadApiMigrations, 4)).sql;
    const progressSql = (await this.database(`${tag}_progress`, runProgressMigrations, 2)).sql;
    const examsSql = (await this.database(`${tag}_exams`, runExamsMigrations, 2)).sql;
    const analyticsSql = (await this.database(`${tag}_analytics`, runAnalyticsMigrations, 2)).sql;

    if (o.platformBackboneUrl) {
      this.platformSql = this.pool(o.platformBackboneUrl, 2);
      await assertPlatformBackboneProvisioned(this.platformSql);
    }

    this.clock = new MockPlannerClock(o.today);
    this.progressProvider = new InMemoryPlannerProgressProvider();

    this.planner = createPlannerApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: `kpss-planner-${tag}`,
        serviceAuthCallersJson: JSON.stringify({
          core: NODE_CREDENTIALS.coreToPlanner,
          "read-api": NODE_CREDENTIALS.readApiToPlanner,
          "platform-planner": o.platformPlannerCredential,
        }),
      },
      verifier: this.verifier,
      dbClient: this.plannerSql,
      repository: new PostgresPlannerRepository(this.plannerSql),
      clock: this.clock,
      progressProvider: this.progressProvider,
      settingsProvider: new InMemoryPlannerSettingsProvider(),
      curriculumProvider: new CanonicalPlannerCurriculumProvider(),
    });
    this.closers.push(() => this.planner.close());

    this.progress = createProgressApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: `kpss-progress-${tag}`,
        serviceAuthCallersJson: JSON.stringify({ "read-api": NODE_CREDENTIALS.readApiToProgress }),
      },
      verifier: this.verifier,
      dbClient: progressSql,
    });
    this.closers.push(() => this.progress.close());

    this.exams = createExamsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: `kpss-exams-${tag}`,
        serviceAuthCallersJson: JSON.stringify({ "read-api": NODE_CREDENTIALS.readApiToExams }),
      },
      verifier: this.verifier,
      repository: new PostgresExamsRepository(examsSql),
    });
    this.closers.push(() => this.exams.close());

    this.analytics = createAnalyticsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: `kpss-analytics-${tag}`,
        serviceAuthCallersJson: JSON.stringify({ "read-api": NODE_CREDENTIALS.readApiToAnalytics }),
      },
      verifier: this.verifier,
      insightsRepository: new PostgresInsightsRepository(analyticsSql),
    });
    this.closers.push(() => this.analytics.close());

    const [pl, p, ex, an] = await Promise.all([
      this.planner.server.listen(0, "127.0.0.1"),
      this.progress.server.listen(0, "127.0.0.1"),
      this.exams.server.listen(0, "127.0.0.1"),
      this.analytics.server.listen(0, "127.0.0.1"),
    ]);
    const base = (port: number) => `http://127.0.0.1:${port}`;
    this.plannerBaseUrl = base(pl.port);

    this.rt = composeReadApiRuntime({
      l4: this.l4Sql,
      backbone: this.backboneSql,
      platform: { baseUrl: o.springBaseUrl, credential: o.readApiToPlatformCredential, ...SOURCE_CONFIG },
      progress: { baseUrl: base(p.port), credential: NODE_CREDENTIALS.readApiToProgress, ...SOURCE_CONFIG },
      planner: { baseUrl: this.plannerBaseUrl, credential: NODE_CREDENTIALS.readApiToPlanner, ...SOURCE_CONFIG },
      exams: { baseUrl: base(ex.port), credential: NODE_CREDENTIALS.readApiToExams, ...SOURCE_CONFIG },
      analytics: { baseUrl: base(an.port), credential: NODE_CREDENTIALS.readApiToAnalytics, ...SOURCE_CONFIG },
      batchSize: 200,
    });
    this.readServer = createReadApiServer({
      sql: this.l4Sql,
      serviceAuthCallersJson: JSON.stringify({ core: NODE_CREDENTIALS.coreToReadApi }),
      now: () => o.readApiNow,
    });
    this.closers.push(() => this.readServer.close());
    const r = await this.readServer.listen(0, "127.0.0.1");
    this.readApiBaseUrl = base(r.port);
  }

  // -------------------------------------------------------------------------------------------- relays and consumers

  /** The EXISTING Node relay to the Node backbone, drained (read-api consumes `planner.day.changed`). */
  async relayNode(): Promise<number> {
    let published = 0;
    for (let i = 0; i < 200; i++) {
      const r = await plannerRelayDrainOnce(this.plannerSql, new PlannerBackbone(this.backboneSql), { batchSize: 200 });
      if (r.failed !== 0 || r.rejectedBySourceAuthority !== 0) throw new Error(`Node relay failed: ${JSON.stringify(r)}`);
      published += r.published;
      if (r.claimed === 0) return published;
    }
    throw new Error("the Node relay did not drain");
  }

  /** W8-T's platform relay, drained; every pass must be fence-clean (no rejection, no conflict). */
  async relayPlatform(): Promise<{ published: number; passes: PlatformRelayDrainResult[] }> {
    if (!this.platformSql) throw new Error("relayPlatform called without platformBackboneUrl");
    const passes: PlatformRelayDrainResult[] = [];
    let published = 0;
    for (let i = 0; i < 200; i++) {
      const r = await platformRelayDrainOnce(this.plannerSql, this.platformSql, { batchSize: 500 });
      passes.push(r);
      if (r.busy) throw new Error("the platform relay was busy (no other relay runs in this test)");
      if (r.rejected !== 0 || r.conflicts !== 0) throw new Error(`platform relay refused rows: ${JSON.stringify(r.failures)}`);
      published += r.published;
      if (r.selected === 0) return { published, passes };
    }
    throw new Error("the platform relay did not drain");
  }

  /** read-api's consume duty until its backbone backlog is empty. Returns the summed outcomes. */
  async consumeReadApi(): Promise<Record<string, number>> {
    const outcomes: Record<string, number> = {};
    for (let i = 0; i < 200; i++) {
      const pass = await this.rt.consume();
      for (const [k, v] of Object.entries(pass.byOutcome)) outcomes[k] = (outcomes[k] ?? 0) + v;
      if (Number((await this.rt.projectionStats()).backbonePending) === 0) return outcomes;
    }
    throw new Error("the read-api consumer did not drain");
  }

  /**
   * Every read-api bootstrap duty (each SNAPSHOT_REQUIRED source, then the Preparation-scope repair) for each learner, in
   * the runtime's own order, then a consume. Returns `source → outcome` per learner.
   */
  async bootstrapReadApi(learners: readonly string[]): Promise<Record<string, Record<string, string>>> {
    const out: Record<string, Record<string, string>> = {};
    for (const user of learners) {
      out[user] = {};
      for (const target of this.rt.bootstrapTargets) {
        const r = await target.bootstrapLearner(user);
        out[user][target.source] = r.code ? `${r.status}:${r.code}` : r.status;
      }
    }
    await this.consumeReadApi();
    return out;
  }

  /** The Node relay + read-api consumer step (the read path stays current). */
  async pumpReadPath(): Promise<void> {
    await this.relayNode();
    await this.consumeReadApi();
  }

  // -------------------------------------------------------------------------------------------- HTTP helpers

  userToken(userId: string): string {
    const token = `synthetic-w8x-user-jwt-${userId}`;
    this.verifier.registerMockToken(token, { sub: userId, email: `${userId.slice(0, 8)}@w8x.kpss.test`, role: "authenticated" });
    return token;
  }

  /** One planner-api call as the learner (Bearer token); throws on a non-2xx answer. */
  async asLearner<T = unknown>(userId: string, method: string, route: string, body?: unknown): Promise<T> {
    this.correlationSeq++;
    const res = await fetch(`${this.plannerBaseUrl}${route}`, {
      method,
      headers: {
        authorization: `Bearer ${this.userToken(userId)}`,
        [HEADER_CORRELATION_ID]: `w8x-${this.correlationSeq}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${route} → ${res.status}: ${text.slice(0, 500)}`);
    return (text === "" ? undefined : JSON.parse(text)) as T;
  }

  /** One planner-api internal call as `core` (or `read-api`). */
  async asService<T = unknown>(callerId: "core" | "read-api", method: string, route: string, body?: unknown): Promise<T> {
    this.correlationSeq++;
    const credential = callerId === "core" ? NODE_CREDENTIALS.coreToPlanner : NODE_CREDENTIALS.readApiToPlanner;
    const headers: Record<string, string> = {
      [HEADER_CORRELATION_ID]: `w8x-svc-${this.correlationSeq}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...createServiceAuthHeaders({ callerId, credential }),
    };
    const res = await fetch(`${this.plannerBaseUrl}${route}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${callerId} ${method} ${route} → ${res.status}: ${text.slice(0, 500)}`);
    return (text === "" ? undefined : JSON.parse(text)) as T;
  }

  /** Reads `GET /v1/internal/learner-home?userId=` from this stack's read-api server. */
  async readLearnerHome(userId: string): Promise<{ status: number; body: unknown }> {
    const res = await fetch(`${this.readApiBaseUrl}/v1/internal/learner-home?userId=${encodeURIComponent(userId)}`, {
      headers: {
        "x-service-caller": "core",
        "x-service-auth": NODE_CREDENTIALS.coreToReadApi,
      },
    });
    const text = await res.text();
    return { status: res.status, body: text === "" ? null : JSON.parse(text) };
  }

  async close(): Promise<void> {
    await Promise.allSettled(this.closers.splice(0).reverse().map((c) => c()));
    await Promise.allSettled(this.pools.splice(0).map((p) => p.end({ timeout: 2 })));
  }
}
