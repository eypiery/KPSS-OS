/**
 * W11-X — the end-to-end's OWN live PostgreSQL 17 helper (WAVE11_EXECUTION_BRIEF §3.1 item 7, §3.5 W11-X row: "its own
 * live-PG and backbone-DDL helpers; it imports no other slice's test helper").
 *
 *   W11_LIVE_PG_REQUIRED=1 W11_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run src/test/w11-node-domains-e2e.test.ts
 *
 * - `W11_LIVE_PG_REQUIRED` unset → the e2e describe is SKIPPED; that skip is evidence of nothing.
 * - `W11_LIVE_PG_REQUIRED=1` → a missing URL, an unreachable server or a server older than 17 FAILS in `beforeAll`.
 * - The e2e needs FIVE scratch databases at once (game, social, settings, notifications, backbone). Each one is created
 *   here with a random suffix and dropped by {@link W11XLivePg.dropAll} (`WITH (FORCE)`), also after a failure.
 * - Never PGlite (it hides concurrency bugs; the existing `test-pg-helper.ts` silently falls back to it).
 *
 * The variable names do not end in `DATABASE_URL`, so the governance owned-identifier list is unaffected.
 */

import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";

export const W11_LIVE_PG_REQUIRED = process.env.W11_LIVE_PG_REQUIRED === "1";

export interface ScratchDatabase {
  readonly name: string;
  /** The scratch database URL (same server and credentials as the admin URL). */
  readonly url: string;
  /** An assertion pool on the scratch database (the services under test open their own clients). */
  readonly sql: Sql;
}

function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

/** One admin connection on the live PG17 lane plus every scratch database it created. */
export class W11XLivePg {
  private readonly created: ScratchDatabase[] = [];

  private constructor(
    private readonly adminUrl: string,
    private readonly admin: Sql,
    readonly serverVersion: string,
  ) {}

  /** Connects to `W11_LIVE_PG_URL` and checks the server is PostgreSQL >= 17. Throws (never skips) otherwise. */
  static async open(adminUrl: string | undefined = process.env.W11_LIVE_PG_URL): Promise<W11XLivePg> {
    if (!adminUrl) throw new Error("W11_LIVE_PG_REQUIRED=1 but W11_LIVE_PG_URL is not set");
    const admin = postgres(adminUrl, { max: 1, onnotice: () => undefined, connect_timeout: 10 });
    try {
      const [{ version }] = await admin<{ version: string }[]>`SELECT current_setting('server_version') AS version`;
      if (!(Number(version.split(".")[0]) >= 17)) throw new Error(`W11 live-PG lane needs PostgreSQL >= 17, got ${version}`);
      return new W11XLivePg(adminUrl, admin, version);
    } catch (err) {
      await admin.end({ timeout: 2 });
      throw err;
    }
  }

  /** Creates one empty scratch database `<prefix>_<8 hex>` and an assertion pool on it. */
  async create(prefix: string, poolMax = 5): Promise<ScratchDatabase> {
    if (!/^[a-z][a-z0-9_]{0,40}$/.test(prefix)) throw new Error(`invalid scratch database prefix ${prefix}`);
    const name = `${prefix}_${randomBytes(4).toString("hex")}`;
    await this.admin.unsafe(`CREATE DATABASE ${name}`);
    const url = withDatabase(this.adminUrl, name);
    const sql = postgres(url, { max: poolMax, onnotice: () => undefined, prepare: false, connect_timeout: 10 });
    const db: ScratchDatabase = { name, url, sql };
    this.created.push(db);
    return db;
  }

  /** Ends every assertion pool and drops every scratch database (best effort per database), then the admin pool. */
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
    if (errors.length > 0) throw new AggregateError(errors, "W11-X: scratch database cleanup failed");
  }
}
