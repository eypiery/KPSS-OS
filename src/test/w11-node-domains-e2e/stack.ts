/**
 * W11-X — the in-process Wave 11 Node stack (WAVE11_EXECUTION_BRIEF §4 W11-X): the REAL service factories
 * (`createGameApp`, `createSocialApp`, `createSettingsApp`, `createNotificationsApp`) listening on loopback ports with
 * their production repository wiring (each app opens its OWN client from its database URL), on five live PostgreSQL 17
 * scratch databases, plus the relays and the consumer run in-process through their EXPORTED LOOP functions
 * (`runGameRelayLoop`, `runSocialRelayLoop`, `runNotificationConsumerLoop`) and the delivery worker through
 * `startDeliveryWorker`.
 *
 * Every connection string is an argument; nothing here reads a service's database environment variable. The only test
 * doubles are the ones the services themselves ship for local runs: `TestTokenVerifier` (bearer auth), the game-api
 * `MockQuestionProvider` with its `SAMPLE_GAME_QUESTIONS`, and the two mock channel adapters (D-W11-14).
 */

import net from "node:net";
import postgres, { type Sql } from "postgres";
import { TestTokenVerifier, type StructuredLogger } from "@kpss/service-core";

import { createGameApp, type GameAppInstance } from "../../../services/game-api/src/app.js";
import { runGameMigrations } from "../../../services/game-api/src/db/migrate.js";
import { MockQuestionProvider } from "../../../services/game-api/src/domain/question-provider.js";
import { SAMPLE_GAME_QUESTIONS } from "../../../services/game-api/src/domain/mock-data.js";
import { runGameRelayLoop, type GameRelayRunSummary } from "../../../services/game-api/src/events/game-outbox-relay.js";

import { createSocialApp, type SocialAppInstance } from "../../../services/social-api/src/app.js";
import { runSocialMigrations } from "../../../services/social-api/src/db/migrate.js";
import { runSocialRelayLoop, type SocialRelayRunSummary } from "../../../services/social-api/src/events/social-outbox-relay.js";

import { createSettingsApp, type SettingsAppInstance } from "../../../services/settings-api/src/app.js";
import { runSettingsMigrations } from "../../../services/settings-api/src/db/migrate.js";

import { createNotificationsApp, type NotificationsAppInstance } from "../../../services/notifications-api/src/app.js";
import { runNotificationsMigrations } from "../../../services/notifications-api/src/db/migrate.js";
import {
  runNotificationConsumerLoop,
  type NotificationConsumerRunSummary,
} from "../../../services/notifications-api/src/backbone/notification-consumer.js";
import {
  openBackboneReadConnection,
  postgresBackboneQueryPort,
} from "../../../services/notifications-api/src/backbone/platform-backbone-reader.js";
import { NOTIFICATION_CHANNELS } from "../../../services/notifications-api/src/domain/types.js";

import { ensurePlatformBackboneSchema } from "./backbone-ddl";
import type { ScratchDatabase, W11XLivePg } from "./live-pg";

/** Stage-1 caller registries of the two internal routes the journeys call (test credentials, local only). */
export const GAME_FINALIZE_CALLER = "realtime-game" as const;
export const GAME_FINALIZE_CREDENTIAL = "w11x-e2e-game-finalize-credential";
export const SETTINGS_REFRESH_CALLER = "nightly-refresh" as const;
export const SETTINGS_REFRESH_CREDENTIAL = "w11x-e2e-settings-refresh-credential";

/** Loop sleeps: short, so a journey never waits on a default 1-2 s idle sleep. */
const IDLE_SLEEP_MS = 25;
const FAILURE_SLEEP_MS = 50;

/** Silent structured logger that keeps error events for diagnosis. */
export function quietLogger(errors: string[] = []): StructuredLogger {
  const logger: StructuredLogger = {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: (event, error) => {
      errors.push(`${event}: ${error instanceof Error ? error.message : String(error ?? "")}`);
    },
    child: () => logger,
  };
  return logger;
}

export interface HttpReply<T = unknown> {
  status: number;
  json: T;
}

/** A loopback JSON client for one service. */
export class ServiceClient {
  constructor(readonly baseUrl: string) {}

  async request<T = unknown>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<HttpReply<T>> {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await res.text();
    let json: unknown = null;
    if (text.length > 0) {
      try {
        json = JSON.parse(text);
      } catch {
        json = text;
      }
    }
    return { status: res.status, json: json as T };
  }
}

/** A loopback port nothing listens on (an "unreachable backbone"): bind port 0, read it, close. */
export async function closedLoopbackPort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => (port > 0 ? resolve(port) : reject(new Error("no loopback port"))));
    });
  });
}

/**
 * Runs `loop(signal)` in the background until `done()` is true (polled), then aborts it and waits for it to stop.
 * Throws when `done()` is still false after `timeoutMs` (the loop is stopped first).
 */
export async function runLoopUntil<T>(
  label: string,
  loop: (signal: AbortSignal) => Promise<T>,
  done: () => Promise<boolean>,
  timeoutMs = 60_000,
): Promise<T> {
  const controller = new AbortController();
  const running = loop(controller.signal);
  const deadline = Date.now() + timeoutMs;
  let reached = false;
  try {
    while (Date.now() < deadline) {
      if (await done()) {
        reached = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
  } finally {
    controller.abort();
  }
  const summary = await running;
  if (!reached) throw new Error(`${label}: condition not reached within ${timeoutMs} ms`);
  return summary;
}

export interface W11XStackDatabases {
  game: ScratchDatabase;
  social: ScratchDatabase;
  settings: ScratchDatabase;
  notifications: ScratchDatabase;
  backbone: ScratchDatabase;
}

export class W11XStack {
  readonly verifier = new TestTokenVerifier();
  readonly errors: string[] = [];
  private readonly closers: Array<() => Promise<void>> = [];

  game!: GameAppInstance;
  social!: SocialAppInstance;
  settings!: SettingsAppInstance;
  notifications!: NotificationsAppInstance;
  gameApi!: ServiceClient;
  socialApi!: ServiceClient;
  settingsApi!: ServiceClient;
  notificationsApi!: ServiceClient;
  /** The relays' publishing client on the backbone database. */
  backboneWriter!: Sql;
  /** The consumer's dedicated READ-ONLY backbone connection (`openBackboneReadConnection`). */
  backboneReader!: Sql;
  /** Pools the relays and the consumer run on (the services' own databases). */
  gameRelaySql!: Sql;
  socialRelaySql!: Sql;
  notificationsWorkerSql!: Sql;

  private constructor(readonly db: W11XStackDatabases) {}

  /** Creates the five scratch databases, applies each service's own migrations and the backbone DDL, boots the apps. */
  static async start(pg: W11XLivePg): Promise<W11XStack> {
    const db: W11XStackDatabases = {
      game: await pg.create("w11x_game"),
      social: await pg.create("w11x_social"),
      settings: await pg.create("w11x_settings"),
      notifications: await pg.create("w11x_notifications"),
      backbone: await pg.create("w11x_backbone"),
    };
    await runGameMigrations(db.game.sql);
    await runSocialMigrations(db.social.sql);
    await runSettingsMigrations(db.settings.sql);
    await runNotificationsMigrations(db.notifications.sql);
    await ensurePlatformBackboneSchema(db.backbone.sql);

    const stack = new W11XStack(db);
    await stack.boot();
    return stack;
  }

  private async boot(): Promise<void> {
    const logger = quietLogger(this.errors);

    this.game = createGameApp({
      config: {
        port: 0,
        environment: "test",
        databaseUrl: this.db.game.url,
        contentApiBaseUrl: undefined,
        finalizeCommandEnabled: true,
        serviceAuthCallersJson: JSON.stringify({ [GAME_FINALIZE_CALLER]: GAME_FINALIZE_CREDENTIAL }),
      },
      verifier: this.verifier,
      logger,
      questionProvider: new MockQuestionProvider(SAMPLE_GAME_QUESTIONS),
    });
    this.closers.push(() => this.game.close());
    this.gameApi = new ServiceClient(`http://127.0.0.1:${(await this.game.server.listen(0, "127.0.0.1")).port}`);

    this.social = createSocialApp({
      config: { port: 0, environment: "test", databaseUrl: this.db.social.url },
      verifier: this.verifier,
      logger,
    });
    this.closers.push(() => this.social.close());
    this.socialApi = new ServiceClient(`http://127.0.0.1:${(await this.social.server.listen(0, "127.0.0.1")).port}`);

    this.settings = createSettingsApp({
      config: {
        port: 0,
        environment: "test",
        settingsDatabaseUrl: this.db.settings.url,
        serviceAuthCallersJson: JSON.stringify({ [SETTINGS_REFRESH_CALLER]: SETTINGS_REFRESH_CREDENTIAL }),
        serviceSecret: undefined,
      },
      verifier: this.verifier,
      logger,
    });
    this.closers.push(() => this.settings.close());
    this.settingsApi = new ServiceClient(`http://127.0.0.1:${(await this.settings.server.listen(0, "127.0.0.1")).port}`);

    this.notifications = createNotificationsApp({
      config: { port: 0, environment: "test", databaseUrl: this.db.notifications.url },
      logger,
    });
    this.closers.push(() => this.notifications.close());
    this.notificationsApi = new ServiceClient(
      `http://127.0.0.1:${(await this.notifications.server.listen(0, "127.0.0.1")).port}`,
    );

    // The relay / consumer / worker processes own separate clients, as their entry points do (`relay-index.ts`,
    // `consumer-index.ts`, `worker-index.ts`): never the HTTP app's pool.
    this.gameRelaySql = postgres(this.db.game.url, { max: 2, prepare: false, onnotice: () => undefined });
    this.socialRelaySql = postgres(this.db.social.url, { max: 2, prepare: false, onnotice: () => undefined });
    this.notificationsWorkerSql = postgres(this.db.notifications.url, { max: 4, prepare: false, onnotice: () => undefined });
    this.backboneWriter = postgres(this.db.backbone.url, { max: 2, prepare: false, connect_timeout: 10, onnotice: () => undefined });
    this.backboneReader = openBackboneReadConnection(this.db.backbone.url);
    for (const sql of [this.gameRelaySql, this.socialRelaySql, this.notificationsWorkerSql, this.backboneWriter, this.backboneReader]) {
      this.closers.push(() => sql.end({ timeout: 3 }));
    }
  }

  /** Registers a bearer token for `userId` on the shared `TestTokenVerifier` and returns it. */
  tokenFor(userId: string): string {
    const token = `w11x-token-${userId}`;
    this.verifier.registerMockToken(token, { sub: userId, email: `${userId.slice(0, 8)}@w11x.test`, role: "authenticated" });
    return token;
  }

  /** The game relay loop (W11-R) until the game outbox has no unpublished row. */
  async drainGameRelay(platformSql: Sql = this.backboneWriter): Promise<GameRelayRunSummary> {
    return runLoopUntil(
      "game relay",
      (signal) => runGameRelayLoop(this.gameRelaySql, platformSql, { signal, idleSleepMs: IDLE_SLEEP_MS, failureSleepMs: FAILURE_SLEEP_MS, logger: quietLogger(this.errors) }),
      async () => (await unpublished(this.db.game.sql, "game_outbox")) === 0,
    );
  }

  /** The social relay loop (W11-R) until the social outbox has no unpublished row. */
  async drainSocialRelay(platformSql: Sql = this.backboneWriter): Promise<SocialRelayRunSummary> {
    return this.runSocialRelayUntil(async () => (await unpublished(this.db.social.sql, "social_outbox")) === 0, platformSql);
  }

  /** The social relay loop (W11-R) against `platformSql` until `done()`; pass errors are appended to `errors`. */
  async runSocialRelayUntil(
    done: () => Promise<boolean>,
    platformSql: Sql = this.backboneWriter,
    errors: string[] = this.errors,
  ): Promise<SocialRelayRunSummary> {
    return runLoopUntil(
      "social relay",
      (signal) => runSocialRelayLoop(this.socialRelaySql, platformSql, { signal, idleSleepMs: IDLE_SLEEP_MS, failureSleepMs: FAILURE_SLEEP_MS, logger: quietLogger(errors) }),
      done,
    );
  }

  /**
   * The notifications consumer loop (W11-R) on the read-only backbone connection until `done()` holds and the consumer
   * cursor has caught up with every `notification.created` row on the backbone.
   */
  async consumeNotificationsUntil(
    done: () => Promise<boolean>,
    backbone: Sql = this.backboneReader,
    errors: string[] = this.errors,
  ): Promise<NotificationConsumerRunSummary> {
    return runLoopUntil(
      "notifications consumer",
      (signal) =>
        runNotificationConsumerLoop(this.notificationsWorkerSql, postgresBackboneQueryPort(backbone), {
          signal,
          channels: NOTIFICATION_CHANNELS,
          idleSleepMs: IDLE_SLEEP_MS,
          failureSleepMs: FAILURE_SLEEP_MS,
          logger: quietLogger(errors),
        }),
      done,
    );
  }

  async close(): Promise<void> {
    const results = await Promise.allSettled(this.closers.splice(0).reverse().map((close) => close()));
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed.length > 0) throw new AggregateError(failed.map((f) => f.reason), "W11-X: stack close failed");
  }
}

async function unpublished(sql: Sql, table: "game_outbox" | "social_outbox"): Promise<number> {
  const [row] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM ${sql(table)} WHERE published_at IS NULL`;
  return Number(row?.n ?? 0);
}
