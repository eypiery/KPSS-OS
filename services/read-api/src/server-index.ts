/**
 * @fileoverview W4-O — the Read API read-server entry point. Run it as its OWN process, independent of the projection worker:
 *
 *   npm run serve -w @kpss/read-api
 *
 * Required configuration (fail closed, no fallbacks — see config.ts and the README): `READ_API_DATABASE_URL` (the L4 store),
 * `READ_API_PORT` and `READ_API_SERVICE_AUTH_CALLERS_JSON` (the Stage-1 registry; it must register caller `core`). The server
 * applies NO migration (no DDL, no catalog lock that could contend with the worker): the worker / `npm run db:migrate` own
 * the L4 schema, and `/health/ready` answers 503 until the read model's tables exist — so it can start before or after the
 * worker.
 *
 * W10-P: `READ_API_AI_LEARNER_CONTEXT_ENABLED` (optional, OFF by default) registers the AI learner-context route; with it on,
 * the registry must also register caller `ai-api`.
 */

import { resolveReadApiAiLearnerContextEnabled, resolveReadApiServerConfig } from "./config.js";
import { createReadApiDbClient } from "./db/client.js";
import { createReadApiServer, startReadApiServer } from "./server/read-api-server.js";

/** Read-path session timeouts: a blocked statement fails the request instead of hanging it. */
const SERVER_STATEMENT_TIMEOUT_MS = 5_000;
const SERVER_LOCK_TIMEOUT_MS = 2_000;

/** A message is printed only with any URL credentials removed (a config error may echo a connection string). */
function redacted(message: string): string {
  return message.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]*@/gi, "$1***@");
}

async function main(): Promise<void> {
  const config = resolveReadApiServerConfig();
  const aiLearnerContextEnabled = resolveReadApiAiLearnerContextEnabled();
  const sql = createReadApiDbClient(config.readApiDatabaseUrl, { statementTimeoutMs: SERVER_STATEMENT_TIMEOUT_MS, lockTimeoutMs: SERVER_LOCK_TIMEOUT_MS });
  let server: ReturnType<typeof createReadApiServer>;
  try {
    server = createReadApiServer({ sql, serviceAuthCallersJson: config.serviceAuthCallersJson, aiLearnerContextEnabled });
    await startReadApiServer(server, config.port);
  } catch (error) {
    await sql.end({ timeout: 3 });
    throw error;
  }

  const running = server;
  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) process.exit(1);
    stopping = true;
    console.log(JSON.stringify({ ts: new Date().toISOString(), level: "info", service: "kpss-read-api-server", event: "server_shutting_down", signal }));
    void running
      .close()
      .catch(() => undefined)
      .then(() => sql.end({ timeout: 3 }))
      .then(() => process.exit(0), () => process.exit(1));
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((error) => {
  console.error("[read-api-server] fatal:", error instanceof Error ? `${error.name}: ${redacted(error.message)}` : "NonError");
  process.exit(1);
});
