/**
 * W11-R live PostgreSQL 17 proofs of the game-api → `platform_event_backbone` relay (WAVE11_EXECUTION_BRIEF §4 W11-R
 * tests (2), (3); §3.1 item 7):
 *
 *   W11_LIVE_PG_REQUIRED=1 W11_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run services/game-api/src/__tests__/platform-outbox-relay.live-pg.test.ts
 *
 * - (2) 3 outbox rows written by W11-G's outbox write helper (`insertGameOutboxRow`, the statement the finalization
 *   transaction runs) → 3 backbone rows with matching `eventId`; a re-run publishes 0;
 * - (3) a crash after publish and before mark → ALREADY_PRESENT on the next pass, exactly 1 backbone row, row marked;
 * - two relays running concurrently (`FOR UPDATE SKIP LOCKED`) publish every row exactly once.
 *
 * Two scratch databases (game, backbone), real postgres.js. Never PGlite. With `W11_LIVE_PG_REQUIRED` unset the describe
 * is skipped (not evidence); with it set, a missing URL or an unreachable server FAILS in `beforeAll`.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { W11_LIVE_PG_REQUIRED, createGameScratchDatabase, type GameScratchDatabase } from "./support/w11-live-pg.js";
import { createBackboneScratchDatabase, type BackboneScratchDatabase } from "./support/platform-backbone-ddl.js";
import {
  buildGameOutboxRow,
  buildGameSessionCompletedEnvelope,
  insertGameOutboxRow,
  type GameSessionCompletedEnvelope,
} from "../events/game-outbox.js";
import type { ServerGameResult } from "../domain/types.js";
import { gameRelayDrainOnce, type GameRelayDrainResult } from "../events/game-outbox-relay.js";

function makeEnvelope(): GameSessionCompletedEnvelope {
  return buildGameSessionCompletedEnvelope({
    finalization: {
      sessionId: randomUUID(),
      finalizationVersion: 1,
      evidenceDigest: "b".repeat(64),
      source: "user-finish",
      committedAt: new Date("2026-11-19T11:00:00.000Z"),
    },
    result: {
      userId: randomUUID(),
      mode: "hizli-tur",
      totalScore: 40,
      correctCount: 4,
      wrongCount: 6,
      isPerfect: false,
      durationMs: 30_000,
    } as unknown as ServerGameResult,
  });
}

describe.skipIf(!W11_LIVE_PG_REQUIRED)("W11-R game relay (live PostgreSQL 17)", () => {
  let game: GameScratchDatabase;
  let backbone: BackboneScratchDatabase;

  beforeAll(async () => {
    game = await createGameScratchDatabase("w11r_game", 10);
    backbone = await createBackboneScratchDatabase("w11r_game_bb", 10);
  }, 60_000);

  afterAll(async () => {
    if (game) await game.drop();
    if (backbone) await backbone.drop();
  });

  beforeEach(async () => {
    await game.sql`DELETE FROM game_outbox`;
    await backbone.sql`DELETE FROM platform_event_backbone`;
  });

  async function write(n: number): Promise<GameSessionCompletedEnvelope[]> {
    const out: GameSessionCompletedEnvelope[] = [];
    for (let i = 0; i < n; i++) {
      const e = makeEnvelope();
      await insertGameOutboxRow(game.sql, buildGameOutboxRow(e, new Date(Date.UTC(2026, 10, 19, 11, 0, 0) + i)));
      out.push(e);
    }
    return out;
  }

  async function backboneIds(): Promise<string[]> {
    const rows = await backbone.sql<{ event_id: string }[]>`SELECT event_id::text AS event_id FROM platform_event_backbone ORDER BY event_id`;
    return rows.map((r) => r.event_id);
  }

  async function unpublished(): Promise<number> {
    const [r] = await game.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM game_outbox WHERE published_at IS NULL`;
    return r!.n;
  }

  it("(2) 3 outbox rows → 3 backbone rows with matching eventId (jsonb object); a re-run publishes 0", async () => {
    const envelopes = await write(3);
    const first = await gameRelayDrainOnce(game.sql, backbone.sql);
    expect(first).toMatchObject({ claimed: 3, published: 3, marked: 3, rejected: 0, conflicts: 0, platformTransactions: 1 });
    expect(await backboneIds()).toEqual(envelopes.map((e) => e.eventId).sort());
    const types = await backbone.sql<{ t: string }[]>`SELECT DISTINCT jsonb_typeof(envelope) AS t FROM platform_event_backbone`;
    expect(types.map((r) => r.t)).toEqual(["object"]);
    expect(await unpublished()).toBe(0);

    const again = await gameRelayDrainOnce(game.sql, backbone.sql);
    expect(again).toMatchObject({ claimed: 0, published: 0, marked: 0 });
    expect(await backboneIds()).toHaveLength(3);
  });

  it("(3) a crash after publish and before mark → ALREADY_PRESENT, exactly 1 backbone row, the outbox row marked", async () => {
    const [envelope] = await write(1);
    await expect(
      gameRelayDrainOnce(game.sql, backbone.sql, {
        hooks: {
          afterPublish: () => {
            throw new Error("injected crash");
          },
        },
      }),
    ).rejects.toThrow(/injected crash/);
    expect(await backboneIds()).toEqual([envelope!.eventId]);
    expect(await unpublished()).toBe(1);

    const retry = await gameRelayDrainOnce(game.sql, backbone.sql);
    expect(retry).toMatchObject({ claimed: 1, published: 0, alreadyPresent: 1, marked: 1 });
    expect(await backboneIds()).toEqual([envelope!.eventId]);
    expect(await unpublished()).toBe(0);
  });

  it("two concurrent relays (SKIP LOCKED) publish 40 rows exactly once", async () => {
    const envelopes = await write(40);
    const results: GameRelayDrainResult[] = [];
    const relay = async () => {
      for (let i = 0; i < 20; i++) {
        const r = await gameRelayDrainOnce(game.sql, backbone.sql, { batchSize: 7 });
        results.push(r);
        if (r.claimed === 0) return;
      }
    };
    await Promise.all([relay(), relay()]);
    expect(results.reduce((n, r) => n + r.published, 0)).toBe(40);
    expect(results.reduce((n, r) => n + r.alreadyPresent, 0)).toBe(0);
    expect(await backboneIds()).toEqual(envelopes.map((e) => e.eventId).sort());
    expect(await unpublished()).toBe(0);
  });
});
