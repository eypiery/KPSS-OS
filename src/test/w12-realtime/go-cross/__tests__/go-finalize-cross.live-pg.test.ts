/**
 * @fileoverview W12-GC — Go cross-language reserve & finalize tests against real `game-api` + live PostgreSQL 17
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-13/20, §4 "W12-GC").
 *
 * Reproduces W12-H tests 1–5 and 8 using Go's `internal/client` + `internal/journal` against `launchStack` on a
 * scratch PG17 database, AND builds/spawns `services/realtime-game/cmd/realtime-game` to verify an end-to-end
 * WebSocket game session (`hello` -> `question` -> `answer` -> `finalize-status: confirmed` -> `terminated: finished`).
 *
 *   W12_LIVE_PG_REQUIRED=1 W12_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run src/test/w12-realtime/go-cross/__tests__/go-finalize-cross.live-pg.test.ts
 */

import { execFileSync, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  W12_LIVE_PG_REQUIRED,
  W12_LIVE_PG_URL,
  createGameScratchDatabase,
  type GameScratchDatabase,
} from "../../../../../services/game-api/src/__tests__/support/w12-live-pg.js";
import { createWebSocketTransport } from "../../../../../scripts/w12/load/transport.js";
import { launchStack, type LaunchedStack } from "../../harness/launch-stack.js";
import { createReserveClient } from "../../harness/reserve-client-ref.js";
import { buildGoChildEnv, execCommandAsync, spawnRealtimeGame, stopChildProcess } from "../go-process.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
const GO_SERVICE_DIR = path.join(REPO_ROOT, "services", "realtime-game");
const SHOULD_RUN = Boolean(W12_LIVE_PG_URL) || W12_LIVE_PG_REQUIRED;

describe.skipIf(!SHOULD_RUN)("W12-GC Go cross-language finalize & WebSocket E2E — live PostgreSQL 17", () => {
  let db: GameScratchDatabase;
  let stack: LaunchedStack;
  let tmpDir: string;
  let goBinaryPath: string;
  let goProcess: ChildProcess | undefined;
  let goPort: number;

  beforeAll(async () => {
    db = await createGameScratchDatabase("w12gc_fin");
    stack = await launchStack({ db, dbPrefix: "w12gc" });

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "w12-gc-cross-"));
    const binName = process.platform === "win32" ? "realtime-game.exe" : "realtime-game";
    goBinaryPath = path.join(tmpDir, binName);

    execFileSync("go", ["build", "-o", goBinaryPath, "./cmd/realtime-game"], {
      cwd: GO_SERVICE_DIR,
      stdio: "pipe",
    });

    const spawned = await spawnRealtimeGame({
      binaryPath: goBinaryPath,
      cwd: GO_SERVICE_DIR,
      tmpRoot: tmpDir,
      label: "finalize-node",
      gameApiUrl: stack.gameApiUrl,
      serviceCaller: stack.serviceAuth.callerId,
      serviceAuthSecret: stack.serviceAuth.credential,
      jwksPath: stack.jwksPath,
      jwtIssuer: stack.issuer,
      jwtAudience: stack.audience,
      perNodeCap: 50,
    });
    goProcess = spawned.proc;
    goPort = spawned.port;
  }, 90_000);

  afterAll(async () => {
    await stopChildProcess(goProcess);
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    await stack?.stop();
    if (db) await db.drop();
  });

  it("reproduces H tests 1, 2, 3, 4 & 8 from Go internal/client + internal/journal against real game-api + PG17", async () => {
    const userSub = randomUUID();
    const userToken = await stack.mint(userSub);
    const replayBefore = stack.app.finalizeMetrics.snapshot().values.replay;

    const { stdout } = await execCommandAsync(
      "go",
      ["test", "-v", "./internal/client", "-run", "^TestCrossLiveGameApi_RetriesConcurrentRebindPendingLostReserve$"],
      {
        cwd: GO_SERVICE_DIR,
        env: buildGoChildEnv({
          W12_GO_CROSS_GAME_API_URL: stack.gameApiUrl,
          W12_GO_CROSS_SERVICE_CREDENTIAL: stack.serviceAuth.credential,
          W12_GO_CROSS_USER_TOKEN: userToken,
        }),
      },
    );

    expect(stdout).toContain("PASS");

    // H2 executed 16 concurrent identical finalizes -> 15 duplicate replays recorded by game-api.
    const replayAfter = stack.app.finalizeMetrics.snapshot().values.replay;
    expect(replayAfter - replayBefore).toBeGreaterThanOrEqual(15 + 49);

    // Verify every session created by this user in PG17 has authority='realtime' and at most 1 result/outbox row.
    const rows = await db.sql<Array<{ id: string; authority: string; fin_count: number; res_count: number; out_count: number }>>`
      SELECT
        s.id,
        s.authority,
        (SELECT COUNT(*)::int FROM game_session_finalizations f WHERE f.session_id = s.id) AS fin_count,
        (SELECT COUNT(*)::int FROM game_results r WHERE r.session_id = s.id) AS res_count,
        (SELECT COUNT(*)::int FROM game_outbox o WHERE o.aggregate_id = s.id::text) AS out_count
      FROM game_sessions s
      WHERE s.user_id = ${userSub}
    `;
    expect(rows.length).toBe(5);
    for (const row of rows) {
      expect(row.authority).toBe("realtime");
      expect(row.fin_count).toBeLessThanOrEqual(1);
      expect(row.res_count).toBeLessThanOrEqual(1);
      expect(row.out_count).toBeLessThanOrEqual(1);
    }
  }, 60_000);

  it("reproduces H test 5 (late finalize when expires_at is in the past -> COMMITTED) from Go against real game-api + PG17", async () => {
    const userSub = randomUUID();
    const userToken = await stack.mint(userSub);
    const reserveClient = createReserveClient({
      gameApiUrl: stack.gameApiUrl,
      callerId: stack.serviceAuth.callerId,
      credential: stack.serviceAuth.credential,
    });

    const reserved = await reserveClient.reserve(userToken, {
      reserveRequestId: randomUUID(),
      mode: "hizli-tur",
      scope: { mode: "karisik" },
    });
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) throw new Error("reserve failed");

    await db.sql`
      UPDATE game_sessions
      SET expires_at = NOW() - INTERVAL '2 hours'
      WHERE id = ${reserved.response.sessionId}
    `;

    const { stdout } = await execCommandAsync(
      "go",
      ["test", "-v", "./internal/client", "-run", "^TestCrossLiveGameApi_LateFinalize$"],
      {
        cwd: GO_SERVICE_DIR,
        env: buildGoChildEnv({
          W12_GO_CROSS_GAME_API_URL: stack.gameApiUrl,
          W12_GO_CROSS_SERVICE_CREDENTIAL: stack.serviceAuth.credential,
          W12_GO_CROSS_USER_TOKEN: userToken,
          W12_GO_CROSS_EXPIRED_SESSION_ID: reserved.response.sessionId,
          W12_GO_CROSS_EXPIRED_ITEM_ID: reserved.response.items[0]!.itemId,
        }),
      },
    );
    expect(stdout).toContain("PASS");

    const [counts] = await db.sql<Array<{ f: number; r: number; o: number }>>`
      SELECT
        (SELECT COUNT(*)::int FROM game_session_finalizations WHERE session_id = ${reserved.response.sessionId}) AS f,
        (SELECT COUNT(*)::int FROM game_results WHERE session_id = ${reserved.response.sessionId}) AS r,
        (SELECT COUNT(*)::int FROM game_outbox WHERE aggregate_id = ${reserved.response.sessionId}) AS o
    `;
    expect(counts).toEqual({ f: 1, r: 1, o: 1 });
  }, 60_000);

  it("plays a live WebSocket round against the spawned Go binary and commits durably to PG17", async () => {
    const userSub = randomUUID();
    const token = await stack.mint(userSub);
    const transport = createWebSocketTransport();
    const conn = await transport.connect(`ws://127.0.0.1:${goPort}/ws`);

    try {
      conn.send({
        type: "hello",
        token,
        start: { mode: "hizli-tur", scope: { mode: "karisik" } },
      });

      const welcome = await conn.nextMessage(5000);
      expect(welcome.type).toBe("welcome");
      if (welcome.type !== "welcome") throw new Error("expected welcome");

      const sessionId = welcome.sessionId;
      for (let i = 0; i < welcome.itemCount; i++) {
        const q = await conn.nextMessage(5000);
        expect(q.type).toBe("question");
        if (q.type !== "question") throw new Error("expected question");
        conn.send({
          type: "answer",
          itemId: q.item.itemId,
          choiceIndex: 0,
          clientSeq: i + 1,
        });
        const res = await conn.nextMessage(5000);
        expect(res.type).toBe("answer-result");
      }

      let sawConfirmed = false;
      let sawFinished = false;
      while (!sawFinished) {
        const msg = await conn.nextMessage(5000);
        if (msg.type === "finalize-status" && msg.state === "confirmed") sawConfirmed = true;
        if (msg.type === "terminated" && msg.outcome === "finished") sawFinished = true;
      }
      expect(sawConfirmed).toBe(true);
      expect(sawFinished).toBe(true);

      const [counts] = await db.sql<Array<{ s: number; f: number; r: number; o: number }>>`
        SELECT
          (SELECT COUNT(*)::int FROM game_sessions WHERE id = ${sessionId} AND authority = 'realtime') AS s,
          (SELECT COUNT(*)::int FROM game_session_finalizations WHERE session_id = ${sessionId}) AS f,
          (SELECT COUNT(*)::int FROM game_results WHERE session_id = ${sessionId}) AS r,
          (SELECT COUNT(*)::int FROM game_outbox WHERE aggregate_id = ${sessionId}) AS o
      `;
      expect(counts).toEqual({ s: 1, f: 1, r: 1, o: 1 });
    } finally {
      await conn.close();
    }
  }, 60_000);
});
