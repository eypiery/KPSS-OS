/**
 * W13-J1 (`WAVE13_EXECUTION_BRIEF.md` §3.1 item 7, §3.5 W13-J1, §4 W13-J1) —
 * Local live PostgreSQL 17 scratch-database helper for `services/analytics-api`.
 *
 *   W13_LIVE_PG_REQUIRED=1 W13_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run services/analytics-api/src/__tests__/w13-jsonb-shape.live-pg.test.ts
 *
 * - `W13_LIVE_PG_REQUIRED` unset -> the live-PG suite skips cleanly (never counted as evidence).
 * - `W13_LIVE_PG_REQUIRED=1` -> missing `W13_LIVE_PG_URL`, non-local host, unreachable server,
 *   or server older than PostgreSQL 17 FAILS in `beforeAll`.
 * - Creates and drops `w13_scratch_<suffix>` databases (`WITH (FORCE)` on teardown).
 * - Never PGlite; never uses any `*DATABASE_URL` env variable name.
 */

import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";

export const W13_LIVE_PG_REQUIRED = process.env.W13_LIVE_PG_REQUIRED === "1";

const ALLOWED_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export interface W13ScratchDatabase {
  readonly name: string;
  readonly url: string;
  readonly sql: Sql;
}

export function assertW13LocalAdminUrl(adminUrl: string | undefined): URL {
  if (!adminUrl || !adminUrl.trim()) {
    throw new Error("W13_LIVE_PG_REQUIRED=1 but W13_LIVE_PG_URL is not set");
  }
  let parsed: URL;
  try {
    parsed = new URL(adminUrl.trim());
  } catch {
    throw new Error("W13_LIVE_PG_URL is not a valid URL");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error(`W13_LIVE_PG_URL must use postgres:// or postgresql://, got ${parsed.protocol}`);
  }
  if (!ALLOWED_LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`W13_LIVE_PG_URL refuses non-local host '${parsed.hostname}'`);
  }
  return parsed;
}

function withDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

export class W13LivePg {
  private readonly created: W13ScratchDatabase[] = [];

  private constructor(
    private readonly adminUrl: string,
    private readonly admin: Sql,
    readonly serverVersion: string,
  ) {}

  static async open(adminUrl: string | undefined = process.env.W13_LIVE_PG_URL): Promise<W13LivePg> {
    assertW13LocalAdminUrl(adminUrl);
    const resolvedUrl = adminUrl!.trim();
    const admin = postgres(resolvedUrl, { max: 1, onnotice: () => undefined, connect_timeout: 10 });
    try {
      const [{ version }] = await admin<{ version: string }[]>`SELECT current_setting('server_version') AS version`;
      const major = Number(version.split(".")[0]);
      if (!Number.isFinite(major) || major < 17) {
        throw new Error(`W13 live-PG lane requires PostgreSQL >= 17, got ${version}`);
      }
      return new W13LivePg(resolvedUrl, admin, version);
    } catch (err) {
      await admin.end({ timeout: 2 });
      throw err;
    }
  }

  async create(suffix = "db", poolMax = 4): Promise<W13ScratchDatabase> {
    if (!/^[a-z0-9_]{1,24}$/.test(suffix)) {
      throw new Error(`invalid w13 scratch suffix '${suffix}'`);
    }
    const name = `w13_scratch_${suffix}_${randomBytes(4).toString("hex")}`;
    await this.admin.unsafe(`CREATE DATABASE ${name}`);
    const url = withDatabase(this.adminUrl, name);
    const sql = postgres(url, {
      max: poolMax,
      onnotice: () => undefined,
      prepare: false,
      connect_timeout: 10,
    });
    const db: W13ScratchDatabase = { name, url, sql };
    this.created.push(db);
    return db;
  }

  async dropAll(): Promise<void> {
    const errors: unknown[] = [];
    for (const db of this.created.splice(0).reverse()) {
      try {
        await db.sql.end({ timeout: 5 });
      } catch (err) {
        errors.push(err);
      }
      try {
        await this.admin.unsafe(`DROP DATABASE IF EXISTS ${db.name} WITH (FORCE)`);
      } catch (err) {
        errors.push(err);
      }
    }
    await this.admin.end({ timeout: 2 });
    if (errors.length > 0) {
      throw new AggregateError(errors, "W13LivePg: scratch database cleanup failed");
    }
  }
}
