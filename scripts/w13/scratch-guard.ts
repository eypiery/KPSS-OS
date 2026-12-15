/**
 * W13-DK (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-5, §4 W13-DK) — Local scratch guard.
 *
 * Refuses (exit 2, before opening any connection) unless:
 *   (a) host is exactly `localhost`, `127.0.0.1`, or `[::1]`
 *   (b) database name starts with `w13_scratch_`
 *
 * Connection URL comes ONLY from `--admin-url` or `W13_LIVE_PG_URL`.
 * Opens a read-only transaction via `sql.begin("READ ONLY", ...)` and never calls raw unsafe SQL.
 */

import postgres, { type Sql, type TransactionSql } from "postgres";

export const ALLOWED_SCRATCH_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
export const SCRATCH_DB_PREFIX = "w13_scratch_";

export class ScratchGuardError extends Error {
  readonly exitCode = 2 as const;
  readonly code = "SCRATCH_GUARD_REFUSED" as const;

  constructor(message: string) {
    super(message);
    this.name = "ScratchGuardError";
  }
}

export interface ValidatedScratchTarget {
  readonly url: string;
  readonly host: string;
  readonly database: string;
}

export type ScratchClientFactory = (url: string) => Sql;

export function defaultScratchClientFactory(url: string): Sql {
  return postgres(url, {
    max: 1,
    prepare: false,
    onnotice: () => undefined,
    connect_timeout: 10,
  });
}

export function resolveScratchUrlFromArgsAndEnv(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | undefined {
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--admin-url" && i + 1 < argv.length) {
      return argv[i + 1];
    }
    if (token.startsWith("--admin-url=")) {
      return token.slice("--admin-url=".length);
    }
  }
  return env.W13_LIVE_PG_URL;
}

export function assertScratchTarget(rawUrl: string | undefined): ValidatedScratchTarget {
  if (!rawUrl || !rawUrl.trim()) {
    throw new ScratchGuardError("Missing connection URL: provide --admin-url or W13_LIVE_PG_URL.");
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new ScratchGuardError("Invalid connection URL syntax.");
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new ScratchGuardError(`Unsupported protocol '${parsed.protocol}'; expected postgres: or postgresql:.`);
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_SCRATCH_HOSTS.has(host)) {
    throw new ScratchGuardError(
      `Refusing non-local host '${parsed.hostname}'. Allowed hosts: localhost, 127.0.0.1, [::1].`,
    );
  }

  const database = parsed.pathname.replace(/^\/+/, "");
  if (!database || database.includes("/")) {
    throw new ScratchGuardError("Connection URL must name a single database path.");
  }

  if (!database.startsWith(SCRATCH_DB_PREFIX) || database.length <= SCRATCH_DB_PREFIX.length) {
    throw new ScratchGuardError(
      `Refusing database '${database}': database name must start with '${SCRATCH_DB_PREFIX}'.`,
    );
  }

  if (!/^[a-zA-Z0-9_]+$/.test(database)) {
    throw new ScratchGuardError(`Refusing database '${database}': contains invalid identifier characters.`);
  }

  return {
    url: parsed.toString(),
    host,
    database,
  };
}

export interface RunWithScratchOptions {
  readonly adminUrl?: string;
  readonly clientFactory?: ScratchClientFactory;
}

export type GuardedResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly exitCode: number; readonly error: Error };

/**
 * Validates the target BEFORE invoking `clientFactory`, then runs `fn` inside
 * `BEGIN TRANSACTION READ ONLY` (`sql.begin("READ ONLY", ...)`).
 */
export async function runWithReadOnlyScratch<T>(
  options: RunWithScratchOptions,
  fn: (tx: TransactionSql, target: ValidatedScratchTarget) => Promise<T>,
): Promise<T> {
  const target = assertScratchTarget(options.adminUrl);
  const factory = options.clientFactory ?? defaultScratchClientFactory;
  const sql = factory(target.url);
  try {
    const result = await sql.begin("READ ONLY", async (tx) => fn(tx, target));
    return result as T;
  } finally {
    await sql.end({ timeout: 2 });
  }
}

export async function guardAndExecute<T>(
  options: RunWithScratchOptions,
  fn: (tx: TransactionSql, target: ValidatedScratchTarget) => Promise<T>,
): Promise<GuardedResult<T>> {
  try {
    const value = await runWithReadOnlyScratch(options, fn);
    return { ok: true, value };
  } catch (err) {
    if (err instanceof ScratchGuardError) {
      return { ok: false, exitCode: err.exitCode, error: err };
    }
    const exitCode =
      typeof err === "object" && err !== null && "exitCode" in err && typeof err.exitCode === "number"
        ? err.exitCode
        : 1;
    return {
      ok: false,
      exitCode,
      error: err instanceof Error ? err : new Error(String(err)),
    };
  }
}
