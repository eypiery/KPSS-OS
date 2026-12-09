/**
 * W11-R — the game-api → `platform_event_backbone` relay, default vitest lane (WAVE11_EXECUTION_BRIEF §4 W11-R):
 *
 *  - the config reader is off by default and fails closed on a typo, a missing / non-postgres / same-database URL;
 *  - (1) disabled → no backbone connection is opened (connection-factory spy), the Game DB is not touched and no row
 *    changes;
 *  - 3 outbox rows → 3 backbone rows with matching `eventId`, published in ONE platform transaction; a re-run publishes 0;
 *  - (3) a crash after the publish and before the mark (injected) → the next pass gets ALREADY_PRESENT, the backbone
 *    still holds exactly 1 row per `eventId` and the outbox rows are marked; a conflicting envelope under the same
 *    `eventId` fails closed and is never marked;
 *  - the fence: an invalid envelope or a foreign type is never published and never marked.
 *
 * Runs on `test-pg-helper.ts` (a live Game DB when configured, else the embedded engine). Real postgres.js + PG17 and
 * concurrent relays: `platform-outbox-relay.live-pg.test.ts`.
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { validateGameSessionCompletedV1Event } from "@kpss/contracts";
import { createTestGameDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { ensurePlatformBackboneSchema } from "./support/platform-backbone-ddl.js";
import {
  buildGameOutboxRow,
  buildGameSessionCompletedEnvelope,
  insertGameOutboxRow,
  type GameSessionCompletedEnvelope,
} from "../events/game-outbox.js";
import type { ServerGameResult } from "../domain/types.js";
import {
  GamePlatformRelayConfigError,
  isGamePlatformRelayEnabled,
  resolveGamePlatformRelayConfig,
} from "../events/platform-relay-config.js";
import {
  PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES,
  preparePlatformEnvelope,
  type PlatformPublishableEnvelope,
} from "../events/platform-backbone-publisher.js";
import {
  checkGameOutboxRow,
  clampGameRelayBatchSize,
  gameRelayDrainOnce,
  runGameRelayIfEnabled,
} from "../events/game-outbox-relay.js";

const BACKBONE_URL = "postgres://u:p@127.0.0.1:5432/kpss_platform_backbone";
const GAME_URL = "postgres://u:p@127.0.0.1:5432/kpss_game";

function makeGameCompletedEnvelope(sessionId = randomUUID()): GameSessionCompletedEnvelope {
  const result = {
    userId: randomUUID(),
    mode: "hizli-tur",
    totalScore: 120,
    correctCount: 8,
    wrongCount: 2,
    isPerfect: false,
    durationMs: 61_000,
  } as unknown as ServerGameResult;
  return buildGameSessionCompletedEnvelope({
    finalization: {
      sessionId,
      finalizationVersion: 1,
      evidenceDigest: "a".repeat(64),
      source: "user-finish",
      committedAt: new Date("2026-11-19T10:00:00.000Z"),
    },
    result,
  });
}

describe("W11-R game relay config (off by default, fail closed)", () => {
  it("unset, empty, 0 and false disable without reading the URL", () => {
    for (const enabled of [undefined, "", "0", "false", " 0 "]) {
      expect(resolveGamePlatformRelayConfig(GAME_URL, { enabled, platformBackboneDatabaseUrl: "not a url" })).toEqual({ enabled: false });
    }
  });

  it("1 and true enable with a distinct postgres URL", () => {
    for (const enabled of ["1", "true"]) {
      expect(resolveGamePlatformRelayConfig(GAME_URL, { enabled, platformBackboneDatabaseUrl: BACKBONE_URL })).toEqual({
        enabled: true,
        platformBackboneDatabaseUrl: BACKBONE_URL,
      });
    }
  });

  it("a typo in the flag is refused, never silently enabled or disabled", () => {
    for (const raw of ["yes", "TRUE", "on", "2", "enabled"]) {
      expect(() => isGamePlatformRelayEnabled(raw)).toThrow(GamePlatformRelayConfigError);
    }
  });

  it("enabled with a missing, malformed, non-postgres or same-database URL fails closed without echoing the value", () => {
    const cases: Array<[string | undefined, RegExp]> = [
      [undefined, /is not set/],
      ["   ", /is not set/],
      ["::::", /not a URL/],
      ["mysql://u:secret-value@h/db", /scheme must be postgres/],
      ["postgres://u:secret-value@h", /no database name/],
      ["postgres://u:secret-value@other-host:5432/KPSS_GAME", /distinct from the Game database/],
    ];
    for (const [url, message] of cases) {
      let thrown: unknown;
      try {
        resolveGamePlatformRelayConfig(GAME_URL, { enabled: "1", platformBackboneDatabaseUrl: url });
      } catch (err) {
        thrown = err;
      }
      expect(thrown, String(url)).toBeInstanceOf(GamePlatformRelayConfigError);
      expect((thrown as Error).message).toMatch(message);
      expect((thrown as Error).message).not.toContain("secret-value");
    }
  });

  it("a batch never exceeds 500 envelopes per platform transaction", () => {
    expect(clampGameRelayBatchSize(undefined)).toBe(PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES);
    expect(clampGameRelayBatchSize(10_000)).toBe(500);
    expect(clampGameRelayBatchSize(0)).toBe(500);
    expect(clampGameRelayBatchSize(7)).toBe(7);
  });
});

describe("W11-R game relay (1): disabled opens no connection", () => {
  it("runGameRelayIfEnabled with the default config returns null and calls neither connection factory", async () => {
    const getGameSql = vi.fn(() => {
      throw new Error("must not open the Game DB");
    });
    const connect = vi.fn(() => {
      throw new Error("must not open the backbone");
    });
    const config = resolveGamePlatformRelayConfig(GAME_URL, { enabled: undefined, platformBackboneDatabaseUrl: BACKBONE_URL });
    const result = await runGameRelayIfEnabled(config, { getGameSql, connect, signal: new AbortController().signal });
    expect(result).toBeNull();
    expect(getGameSql).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });
});

describe("W11-R game relay passes (embedded or live Game DB)", () => {
  let game: TestPostgresInstance;
  let backbone: TestPostgresInstance;

  beforeAll(async () => {
    game = await createTestGameDatabase();
    // A second, separate database for the backbone table (the game schema in it is unused).
    backbone = await createTestGameDatabase();
    await ensurePlatformBackboneSchema(backbone.sql);
  }, 60_000);

  afterAll(async () => {
    await game?.close();
    await backbone?.close();
  });

  beforeEach(async () => {
    await game.sql`DELETE FROM game_outbox`;
    await backbone.sql`DELETE FROM platform_event_backbone`;
  });

  async function writeOutbox(envelope: GameSessionCompletedEnvelope, offsetMs = 0): Promise<void> {
    await insertGameOutboxRow(game.sql, buildGameOutboxRow(envelope, new Date(Date.UTC(2026, 10, 19, 10, 0, 0) + offsetMs)));
  }

  async function outboxState(): Promise<Array<{ event_id: string; published: boolean }>> {
    return game.sql<{ event_id: string; published: boolean }[]>`
      SELECT event_id::text AS event_id, (published_at IS NOT NULL) AS published FROM game_outbox ORDER BY created_at, id
    `;
  }

  async function backboneRows(): Promise<Array<{ event_id: string; event_type: string; append_xid: string }>> {
    return backbone.sql<{ event_id: string; event_type: string; append_xid: string }[]>`
      SELECT event_id::text AS event_id, event_type, append_xid::text AS append_xid FROM platform_event_backbone ORDER BY event_id
    `;
  }

  it("(1) disabled: no backbone connection, no Game DB query, outbox rows untouched", async () => {
    await writeOutbox(makeGameCompletedEnvelope());
    const before = await outboxState();
    const connect = vi.fn((): postgres.Sql => {
      throw new Error("must not open the backbone");
    });
    const getGameSql = vi.fn(() => game.sql);
    await expect(runGameRelayIfEnabled({ enabled: false }, { getGameSql, connect, signal: new AbortController().signal })).resolves.toBeNull();
    expect(connect).not.toHaveBeenCalled();
    expect(getGameSql).not.toHaveBeenCalled();
    expect(await outboxState()).toEqual(before);
    expect(await backboneRows()).toEqual([]);
  });

  it("3 outbox rows → 3 backbone rows with matching eventId in one platform transaction; a re-run publishes 0", async () => {
    const envelopes = [makeGameCompletedEnvelope(), makeGameCompletedEnvelope(), makeGameCompletedEnvelope()];
    for (const [i, e] of envelopes.entries()) {
      expect(validateGameSessionCompletedV1Event(e)).toBe(true);
      await writeOutbox(e, i);
    }
    const first = await gameRelayDrainOnce(game.sql, backbone.sql);
    expect(first).toMatchObject({ claimed: 3, published: 3, alreadyPresent: 0, marked: 3, rejected: 0, conflicts: 0, platformTransactions: 1 });
    const rows = await backboneRows();
    expect(rows.map((r) => r.event_id).sort()).toEqual(envelopes.map((e) => e.eventId).sort());
    expect(new Set(rows.map((r) => r.event_type))).toEqual(new Set(["game.session.completed"]));
    expect(new Set(rows.map((r) => r.append_xid)).size).toBe(1); // one backbone transaction
    expect((await outboxState()).every((r) => r.published)).toBe(true);

    // The stored backbone envelope is the canonical JSON object, equal to what the outbox held.
    const [stored] = await backbone.sql<{ envelope: unknown; canonical_envelope: string }[]>`
      SELECT envelope, canonical_envelope FROM platform_event_backbone WHERE event_id = ${envelopes[0]!.eventId}::uuid
    `;
    const envelope = typeof stored!.envelope === "string" ? JSON.parse(stored!.envelope) : stored!.envelope;
    expect(envelope).toEqual(JSON.parse(JSON.stringify(envelopes[0])));
    expect(stored!.canonical_envelope).toBe(preparePlatformEnvelope(envelopes[0]! as unknown as PlatformPublishableEnvelope).canonical);

    const second = await gameRelayDrainOnce(game.sql, backbone.sql);
    expect(second).toMatchObject({ claimed: 0, published: 0, marked: 0, platformTransactions: 0 });
    expect(await backboneRows()).toHaveLength(3);
  });

  it("(3) a crash after publish and before mark → next pass ALREADY_PRESENT, exactly 1 backbone row, outbox marked", async () => {
    const envelope = makeGameCompletedEnvelope();
    await writeOutbox(envelope);
    await expect(
      gameRelayDrainOnce(game.sql, backbone.sql, {
        hooks: {
          afterPublish: () => {
            throw new Error("injected relay crash after publish");
          },
        },
      }),
    ).rejects.toThrow(/injected relay crash/);
    expect(await backboneRows()).toHaveLength(1);
    expect(await outboxState()).toEqual([{ event_id: envelope.eventId, published: false }]);

    const retry = await gameRelayDrainOnce(game.sql, backbone.sql);
    expect(retry).toMatchObject({ claimed: 1, published: 0, alreadyPresent: 1, marked: 1, conflicts: 0 });
    const rows = await backboneRows();
    expect(rows.filter((r) => r.event_id === envelope.eventId)).toHaveLength(1);
    expect(await outboxState()).toEqual([{ event_id: envelope.eventId, published: true }]);
  });

  it("(3) a conflicting envelope under the same eventId fails closed: reported, never overwritten, never marked", async () => {
    const envelope = makeGameCompletedEnvelope();
    await writeOutbox(envelope);
    const foreign = { ...envelope, payload: { ...envelope.payload, totalScore: 999 } };
    const foreignCanonical = preparePlatformEnvelope(foreign).canonical;
    await backbone.sql`
      INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
      VALUES (${envelope.eventId}::uuid, ${envelope.type}, ${foreignCanonical}, ${foreignCanonical}::text::jsonb)
    `;
    for (let pass = 0; pass < 2; pass++) {
      const r = await gameRelayDrainOnce(game.sql, backbone.sql);
      expect(r).toMatchObject({ claimed: 1, published: 0, alreadyPresent: 0, marked: 0, conflicts: 1 });
      expect(r.failures[0]?.reason).toMatch(/CONFLICT/);
    }
    expect(await outboxState()).toEqual([{ event_id: envelope.eventId, published: false }]);
    const [kept] = await backbone.sql<{ canonical_envelope: string }[]>`
      SELECT canonical_envelope FROM platform_event_backbone WHERE event_id = ${envelope.eventId}::uuid
    `;
    expect(kept!.canonical_envelope).toBe(foreignCanonical);
  });

  it("the fence: an invalid envelope or a foreign type is never published and never marked; valid rows still go out", async () => {
    const valid = makeGameCompletedEnvelope();
    const invalid = makeGameCompletedEnvelope();
    await writeOutbox(valid, 0);
    await insertGameOutboxRow(game.sql, {
      ...buildGameOutboxRow(invalid, new Date(Date.UTC(2026, 10, 19, 10, 0, 1))),
      envelope: { ...invalid, payload: { ...invalid.payload, totalScore: -5 } } as GameSessionCompletedEnvelope,
    });
    const r = await gameRelayDrainOnce(game.sql, backbone.sql);
    expect(r).toMatchObject({ claimed: 2, published: 1, marked: 1, rejected: 1 });
    expect(r.failures.map((f) => f.eventId)).toEqual([invalid.eventId]);
    expect((await backboneRows()).map((x) => x.event_id)).toEqual([valid.eventId]);
    expect(await outboxState()).toEqual([
      { event_id: valid.eventId, published: true },
      { event_id: invalid.eventId, published: false },
    ]);

    expect(checkGameOutboxRow({ eventId: valid.eventId, eventType: "notification.created", envelope: valid })).toMatch(/not relayed/);
    expect(checkGameOutboxRow({ eventId: randomUUID(), eventType: valid.type, envelope: valid })).toMatch(/differs from the row/);
    expect(checkGameOutboxRow({ eventId: valid.eventId, eventType: valid.type, envelope: valid })).toBeNull();
  });
});
