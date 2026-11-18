/**
 * @fileoverview W11-S — LOCAL operator CLI for the Social-owned moderator role (D-W11-4).
 *
 *   SOCIAL_DATABASE_URL=postgres://...@127.0.0.1:5432/social npm run moderator -w @kpss/social-api -- \
 *     grant <userId> --operator <name>
 *   ... revoke <userId> --operator <name>
 *
 * - Reads `SOCIAL_DATABASE_URL` only (Social's own DB; never another context's URL, never a central authz table).
 * - Refuses a non-local host (like `assertLocalPostgresUrl`) BEFORE any connection is opened: only localhost,
 *   127.0.0.0/8, ::1 or *.localhost, judged as the postgres.js driver resolves the URL (no `?host=`, no empty host,
 *   no percent-encoded or multi-host authority; unix sockets are refused). The URL is never echoed.
 * - Every change is audited in `social_moderation_actions` in the same transaction (operator name recorded).
 * - Does not run migrations; the schema must exist (`npm run db:migrate`).
 *
 * Exit codes: 0 ok (incl. "no change"), 1 runtime failure, 2 usage error, 3 refused (non-local / missing URL).
 */

import postgres from "postgres";
import { PostgresSocialModerationRepository } from "../adapters/postgres-social-repository.js";
import { isUuid } from "../events/social-outbox.js";

export const MODERATOR_CLI_EXIT = { OK: 0, FAILURE: 1, USAGE: 2, REFUSED: 3 } as const;

const OPERATOR_RE = /^[A-Za-z0-9._@-]{1,64}$/;
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export class NonLocalSocialDatabaseError extends Error {
  constructor(reason: string) {
    super(`moderator CLI refused: ${reason}. Only a LOCAL Social database is allowed.`);
    this.name = "NonLocalSocialDatabaseError";
  }
}

function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (LOCAL_HOSTNAMES.has(host) || host.endsWith(".localhost")) return true;
  return /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(host) && host.split(".").every((part) => Number(part) <= 255);
}

/**
 * The host segment exactly as postgres.js (3.4 `parseUrl`) derives it: the authority up to the first `/` or `?`,
 * everything after its first `@`, then percent-DECODED. A `,` in it makes the driver dial several hosts.
 */
function driverHostSegment(raw: string): string {
  const authority = raw.slice(raw.indexOf("://") + 3).split(/[?/]/)[0] ?? "";
  return decodeURIComponent(authority.slice(authority.indexOf("@") + 1));
}

/**
 * Accepts only a postgres URL whose host — as the postgres.js driver will resolve it — is local. Throws before any
 * connection is opened. Deliberately stricter than libpq: the driver never reads `?host=`, falls back to `PGHOST`
 * when the URL has no host, and percent-decodes the authority before splitting multihost lists on `,`, so all of
 * those forms are refused rather than interpreted (a unix-socket URL is therefore refused too; use 127.0.0.1).
 */
export function assertLocalSocialDatabaseUrl(databaseUrl: string | undefined): void {
  if (!databaseUrl || !databaseUrl.trim()) throw new NonLocalSocialDatabaseError("SOCIAL_DATABASE_URL is not set");
  const raw = databaseUrl.trim();
  let url: URL;
  let driverHost: string;
  try {
    url = new URL(raw);
    driverHost = driverHostSegment(raw);
  } catch {
    throw new NonLocalSocialDatabaseError("the database URL is not parseable");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new NonLocalSocialDatabaseError("the database URL is not a postgres:// URL");
  }
  if (url.searchParams.has("host") || url.searchParams.has("hostaddr")) {
    throw new NonLocalSocialDatabaseError("the database URL uses a host query parameter (not honoured by the driver)");
  }
  if (url.hostname === "") {
    throw new NonLocalSocialDatabaseError("the database URL names no host (the driver would fall back to PGHOST)");
  }
  if (url.hostname.includes("%")) {
    throw new NonLocalSocialDatabaseError("the database URL has a percent-encoded host");
  }
  if (url.host.includes(",") || driverHost.includes(",")) {
    throw new NonLocalSocialDatabaseError("the database URL names several hosts");
  }
  if (!isLocalHostname(url.hostname)) {
    throw new NonLocalSocialDatabaseError("the database URL names a non-local host");
  }
}

export interface ModeratorCommand {
  action: "grant" | "revoke";
  userId: string;
  operator: string;
}

export function parseModeratorArgs(argv: readonly string[]): ModeratorCommand {
  const [action, userId, ...rest] = argv;
  if (action !== "grant" && action !== "revoke") {
    throw new Error("usage: moderator grant|revoke <userId> --operator <name>");
  }
  if (!isUuid(userId)) {
    throw new Error("userId must be a UUID (Supabase Auth sub)");
  }
  let operator: string | undefined;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--operator") {
      operator = rest[i + 1];
      i++;
    } else {
      throw new Error(`unknown argument: ${rest[i]}`);
    }
  }
  if (!operator || !OPERATOR_RE.test(operator)) {
    throw new Error("--operator <name> is required (1-64 chars: letters, digits, . _ @ -)");
  }
  return { action, userId, operator };
}

export interface ModeratorCliDeps {
  argv: readonly string[];
  env: Record<string, string | undefined>;
  /** Opens the Social DB pool (test seam; production uses `postgres`). */
  connect?: (url: string) => postgres.Sql;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

export async function runModeratorCli(deps: ModeratorCliDeps): Promise<number> {
  const out = deps.out ?? ((line: string) => console.log(line));
  const err = deps.err ?? ((line: string) => console.error(line));

  let command: ModeratorCommand;
  try {
    command = parseModeratorArgs(deps.argv);
  } catch (e) {
    err(e instanceof Error ? e.message : String(e));
    return MODERATOR_CLI_EXIT.USAGE;
  }

  const databaseUrl = deps.env.SOCIAL_DATABASE_URL;
  try {
    assertLocalSocialDatabaseUrl(databaseUrl);
  } catch (e) {
    err(e instanceof Error ? e.message : String(e));
    return MODERATOR_CLI_EXIT.REFUSED;
  }

  const connect = deps.connect ?? ((url: string) => postgres(url, { max: 1, connect_timeout: 10, onnotice: () => undefined }));
  const sql = connect((databaseUrl as string).trim());
  try {
    const repo = new PostgresSocialModerationRepository(sql);
    const changed =
      command.action === "grant"
        ? await repo.grantModerator(command.userId, command.operator)
        : await repo.revokeModerator(command.userId, command.operator);
    out(
      changed
        ? `${command.action}: ${command.userId} (operator ${command.operator}) — done, audited`
        : `${command.action}: ${command.userId} — no change (already ${command.action === "grant" ? "a moderator" : "not a moderator"})`
    );
    return MODERATOR_CLI_EXIT.OK;
  } catch (e) {
    err(`moderator CLI failed: ${e instanceof Error ? e.message : String(e)}`);
    return MODERATOR_CLI_EXIT.FAILURE;
  } finally {
    await sql.end({ timeout: 2 });
  }
}

const entryPath = process.argv[1]?.replace(/\\/g, "/");
if (process.env.NODE_ENV !== "test" && entryPath && import.meta.url.endsWith(entryPath)) {
  void runModeratorCli({ argv: process.argv.slice(2), env: { SOCIAL_DATABASE_URL: process.env.SOCIAL_DATABASE_URL } }).then(
    (code) => process.exit(code)
  );
}
