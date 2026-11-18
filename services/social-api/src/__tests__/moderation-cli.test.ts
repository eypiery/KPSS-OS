/**
 * W11-S test (4): the operator CLI (`src/cli/moderator.ts`) refuses a non-local Social DB URL — exits non-zero with
 * NO connection opened and NO write (WAVE11_EXECUTION_BRIEF §4 "W11-S"; D-W11-4). A local grant / revoke is audited.
 * The real-PG17 CLI run is in `social-tx.live-pg.test.ts`.
 */

import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import {
  MODERATOR_CLI_EXIT,
  assertLocalSocialDatabaseUrl,
  parseModeratorArgs,
  runModeratorCli,
} from "../cli/moderator.js";
import { PostgresSocialModerationRepository } from "../adapters/postgres-social-repository.js";
import { createTestSocialDatabase, type TestPostgresInstance } from "./test-pg-helper.js";

const USER = "e1111111-0000-4000-8000-0000000000e1";

describe("W11-S moderator CLI", () => {
  it("(4) a non-local URL exits non-zero before any connection is opened (connect spy = 0)", async () => {
    for (const url of [
      "postgres://u:p@db.example.com:5432/social",
      "postgres://u:p@10.0.0.5:5432/social",
      "postgres://u:p@localhost.evil.com/social",
      "postgres://u:p@127.0.0.1,db.example.com/social",
      "postgres:///social?host=db.example.com",
      "postgres:///social?host=/tmp,db.example.com",
      // Review findings: forms where the old guard and the postgres.js driver could disagree about the host.
      "postgres:///social?host=/var/run/postgresql",
      "postgres:///social?host=localhost",
      "postgres://u:p@evil.example.com%2Cx.localhost/social",
      "postgres://u:p@evil.example.com%2Cx.localhost:5432/social",
      "postgres://u:p@127.0.0.1/social?host=db.example.com",
      "postgres://u:p@%2Fvar%2Frun%2Fpostgresql/social",
      "mysql://u:p@localhost/social",
      "not a url",
    ]) {
      const connect = vi.fn();
      const errors: string[] = [];
      const code = await runModeratorCli({
        argv: ["grant", USER, "--operator", "ops"],
        env: { SOCIAL_DATABASE_URL: url },
        connect: connect as unknown as (u: string) => postgres.Sql,
        out: () => undefined,
        err: (line) => errors.push(line),
      });
      expect(code).toBe(MODERATOR_CLI_EXIT.REFUSED);
      expect(connect).not.toHaveBeenCalled();
      expect(errors.join("\n")).not.toContain("u:p@");
    }
  });

  it("a missing SOCIAL_DATABASE_URL is refused; other DB URLs are never read", async () => {
    const connect = vi.fn();
    const code = await runModeratorCli({
      argv: ["grant", USER, "--operator", "ops"],
      env: { DATABASE_URL: "postgres://u:p@127.0.0.1/core", GAME_DATABASE_URL: "postgres://u:p@127.0.0.1/game" },
      connect: connect as unknown as (u: string) => postgres.Sql,
      out: () => undefined,
      err: () => undefined,
    });
    expect(code).toBe(MODERATOR_CLI_EXIT.REFUSED);
    expect(connect).not.toHaveBeenCalled();
  });

  it("bad arguments exit with the usage code and open no connection", async () => {
    for (const argv of [
      [],
      ["promote", USER, "--operator", "ops"],
      ["grant", "not-a-uuid", "--operator", "ops"],
      ["grant", USER],
      ["grant", USER, "--operator", "bad name!"],
      ["grant", USER, "--operator", "ops", "--force"],
    ]) {
      const connect = vi.fn();
      const code = await runModeratorCli({
        argv,
        env: { SOCIAL_DATABASE_URL: "postgres://u:p@127.0.0.1:5432/social" },
        connect: connect as unknown as (u: string) => postgres.Sql,
        out: () => undefined,
        err: () => undefined,
      });
      expect(code).toBe(MODERATOR_CLI_EXIT.USAGE);
      expect(connect).not.toHaveBeenCalled();
    }
    expect(parseModeratorArgs(["revoke", USER, "--operator", "ops@local"])).toEqual({
      action: "revoke",
      userId: USER,
      operator: "ops@local",
    });
  });

  it("accepts local hosts only", () => {
    for (const ok of [
      "postgres://u:p@localhost:5432/social",
      "postgresql://u:p@127.0.0.1:54371/social",
      "postgres://u:p@[::1]:5432/social",
      "postgres://u:p@db.localhost/social",
      "postgres://u:p%40%2Cx@127.0.0.1:5432/social",
      "postgres://u:p%23%2Fx@localhost/social",
    ]) {
      expect(() => assertLocalSocialDatabaseUrl(ok)).not.toThrow();
    }
  });

  it("every URL the guard accepts resolves to local hosts in the real postgres.js driver, even with PGHOST remote", async () => {
    const savedPgHost = process.env.PGHOST;
    process.env.PGHOST = "db.prod.example.com";
    try {
      for (const ok of [
        "postgres://u:p@localhost:5432/social",
        "postgresql://u:p@127.0.0.1:54371/social",
        "postgres://u:p@db.localhost/social",
        "postgres://u:p%40%2Cx@127.0.0.1:5432/social",
        "postgres://u:p%23%2Fx@localhost/social",
      ]) {
        expect(() => assertLocalSocialDatabaseUrl(ok)).not.toThrow();
        // Constructing the pool is lazy (no socket until the first query); only the parsed options are read.
        const sql = postgres(ok, { max: 1 });
        try {
          const options = sql.options as unknown as { host: string[]; path: string | false };
          expect(options.host.every((h) => h === "localhost" || h === "127.0.0.1" || h.endsWith(".localhost"))).toBe(true);
          expect(options.path).toBeFalsy();
        } finally {
          await sql.end({ timeout: 0 });
        }
      }
    } finally {
      if (savedPgHost === undefined) delete process.env.PGHOST;
      else process.env.PGHOST = savedPgHost;
    }
  });

  describe("local grant / revoke (postgres adapter)", () => {
    let db: TestPostgresInstance;
    let connectedUrls: string[];
    let shared: postgres.Sql;

    beforeAll(async () => {
      db = await createTestSocialDatabase();
      connectedUrls = [];
      // The CLI ends its pool; hand it a view of the test pool whose `end` is a no-op.
      const base = db.sql;
      shared = Object.assign((strings: TemplateStringsArray, ...values: unknown[]) => base(strings, ...(values as never[])), {
        begin: base.begin.bind(base),
        json: base.json.bind(base),
        end: async () => undefined,
      }) as unknown as postgres.Sql;
    });

    afterAll(async () => {
      await db.close();
    });

    it("grant then revoke changes the role and audits each change; a repeated grant writes nothing", async () => {
      const run = (action: string) =>
        runModeratorCli({
          argv: [action, USER, "--operator", "cli-op"],
          env: { SOCIAL_DATABASE_URL: "postgres://u:p@127.0.0.1:5432/social" },
          connect: (url) => {
            connectedUrls.push(url);
            return shared;
          },
          out: () => undefined,
          err: () => undefined,
        });
      const repo = new PostgresSocialModerationRepository(db.sql);

      expect(await run("grant")).toBe(MODERATOR_CLI_EXIT.OK);
      expect(await repo.isModerator(USER)).toBe(true);
      expect(await run("grant")).toBe(MODERATOR_CLI_EXIT.OK);
      expect(await run("revoke")).toBe(MODERATOR_CLI_EXIT.OK);
      expect(await repo.isModerator(USER)).toBe(false);

      const audit = await repo.listActions({ targetType: "moderator", targetId: USER });
      expect(audit.map((a) => [a.action, a.operator, a.moderatorUserId])).toEqual([
        ["grant", "cli-op", undefined],
        ["revoke", "cli-op", undefined],
      ]);
      expect(connectedUrls).toHaveLength(3);
    });
  });
});
