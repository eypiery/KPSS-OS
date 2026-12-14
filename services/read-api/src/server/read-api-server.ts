/**
 * @fileoverview W4-O — the Read API's FIRST and only HTTP server (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-O"): the
 * accepted `@kpss/service-core` `HttpServer` carrying exactly the health probes and the ONE LearnerHome read route. It runs
 * as its own worker-independent process (`src/server-index.ts`, `npm run serve`) over the L4 store only — it never touches
 * the event backbone and never calls an owner.
 *
 * Service authentication is strict Stage 1: the caller registry (`READ_API_SERVICE_AUTH_CALLERS_JSON`) is REQUIRED, parsed
 * by the accepted `@kpss/service-core` parser (a malformed registry refuses to start), and must register the route's one
 * caller, `core`. There is no Stage-0 legacy secret for this server.
 *
 * W10-P adds ONE more route, OFF by default: the AI learner-context read route (`GET /v1/internal/ai-learner-context`, caller
 * `ai-api` only), registered ONLY when the server is built with `aiLearnerContextEnabled` (the entry passes
 * `READ_API_AI_LEARNER_CONTEXT_ENABLED`). With it on, the registry must also register caller `ai-api` (refused at start
 * otherwise, never a route nobody can call).
 *
 * The server NEVER migrates (W4-O finding: DDL at server start contended with the worker's locks and could fail the
 * start): the worker / `db:migrate` own the L4 schema, and `/health/ready` answers 503 until the read model's tables exist
 * (a read-only catalog check, remembered once it passes), so the server may start before or after the worker.
 */

import { AI_LEARNER_CONTEXT_CALLER, LEARNER_HOME_CALLER } from "@kpss/contracts";
import { HttpServer, createServiceAuthPolicy, type ServiceAuthPolicy } from "@kpss/service-core";
import type postgres from "postgres";
import { checkReadApiDbHealth } from "../db/client.js";
import { missingReadServerSchemaTables } from "../db/migrate.js";
import type { ProjectionIdentity } from "../projection/model.js";
import { registerAiLearnerContextRoute } from "./ai-learner-context-route.js";
import { registerLearnerHomeRoute } from "./learner-home-route.js";

export const READ_API_SERVICE_NAME = "kpss-read-api";
export const READ_API_CALLER_REGISTRY_NAME = "READ_API_SERVICE_AUTH_CALLERS_JSON";

export interface ReadApiServerOptions {
  /** The L4 store (the only database the server reads). */
  readonly sql: postgres.Sql;
  /** The Stage-1 caller registry JSON (required; never a legacy secret). */
  readonly serviceAuthCallersJson: string;
  /** Default: the runtime's LearnerHome projection identity. */
  readonly projection?: ProjectionIdentity;
  /** The composition clock (test seam). */
  readonly now?: () => Date;
  /** W10-P: registers the AI learner-context route (caller `ai-api`). Default OFF. */
  readonly aiLearnerContextEnabled?: boolean;
}

/** The strict Stage-1 policy of the read server; refuses a registry that cannot authenticate the route's caller. */
export function createReadApiServiceAuthPolicy(serviceAuthCallersJson: string): ServiceAuthPolicy {
  const policy = createServiceAuthPolicy({ registryJson: serviceAuthCallersJson, legacySecret: undefined, configName: READ_API_CALLER_REGISTRY_NAME });
  if (policy.mode !== "stage1" || !Object.prototype.hasOwnProperty.call(policy.callerCredentials, LEARNER_HOME_CALLER)) {
    throw new Error(`${READ_API_CALLER_REGISTRY_NAME} must register the caller "${LEARNER_HOME_CALLER}"; service authentication is unavailable.`);
  }
  return policy;
}

/** Builds the server (not yet listening): health probes + the LearnerHome route (+ the AI learner-context route when on). */
export function createReadApiServer(options: ReadApiServerOptions): HttpServer {
  const policy = createReadApiServiceAuthPolicy(options.serviceAuthCallersJson);
  const aiLearnerContextEnabled = options.aiLearnerContextEnabled === true;
  if (aiLearnerContextEnabled && (policy.mode !== "stage1" || !Object.prototype.hasOwnProperty.call(policy.callerCredentials, AI_LEARNER_CONTEXT_CALLER))) {
    throw new Error(`${READ_API_CALLER_REGISTRY_NAME} must register the caller "${AI_LEARNER_CONTEXT_CALLER}" when the AI learner-context route is enabled.`);
  }
  const server = new HttpServer({ serviceName: READ_API_SERVICE_NAME });

  let schemaReady = false;
  server.get("/health/live", async () => ({ status: "alive" }));
  server.get("/health/ready", async (ctx) => {
    const health = await checkReadApiDbHealth(options.sql);
    if (!health.ok) {
      ctx.res.statusCode = 503;
      return { status: "unavailable", reason: "read-api database unreachable" };
    }
    if (!schemaReady) {
      schemaReady = (await missingReadServerSchemaTables(options.sql)).length === 0;
      if (!schemaReady) {
        ctx.res.statusCode = 503;
        return { status: "unavailable", reason: "read-api schema not migrated" };
      }
    }
    return { status: "ready" };
  });

  registerLearnerHomeRoute(server, {
    sql: options.sql,
    policy,
    ...(options.projection === undefined ? {} : { projection: options.projection }),
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  if (aiLearnerContextEnabled) {
    registerAiLearnerContextRoute(server, {
      sql: options.sql,
      policy,
      ...(options.projection === undefined ? {} : { projection: options.projection }),
      ...(options.now === undefined ? {} : { now: options.now }),
    });
  }
  return server;
}

/** Starts listening; resolves with the bound port (0 picks a free one — tests). */
export async function startReadApiServer(server: HttpServer, port: number, host?: string): Promise<{ port: number; host: string }> {
  return server.listen(port, host);
}
