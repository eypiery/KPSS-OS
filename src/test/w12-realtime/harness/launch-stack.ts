/**
 * @fileoverview W12-H — Go-agnostic stack launcher for Wave 12 harness & cross-language tests
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-20, §4 "W12-H").
 *
 * Boots an in-process `createGameApp` on `127.0.0.1:0` against a live PG17 scratch DB (or in-memory when explicitly
 * requested), enables both `finalizeCommandEnabled` and `reserveCommandEnabled`, generates an ephemeral ES256 JWKS
 * file wired into `SupabaseTokenVerifier({ localJwks })`, registers the `realtime-game` Stage-1 service-auth caller,
 * and returns `{ gameApiUrl, serviceAuth, jwksPath, issuer, audience, mint(sub), app, db, stop() }`.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT, type JSONWebKeySet } from "jose";
import { SupabaseTokenVerifier } from "@kpss/service-core";
import { createGameApp, type GameAppInstance } from "../../../../services/game-api/src/app.js";
import type { QuestionProvider } from "../../../../services/game-api/src/domain/question-provider.js";
import {
  createGameScratchDatabase,
  type GameScratchDatabase,
} from "../../../../services/game-api/src/__tests__/support/w12-live-pg.js";

export interface LaunchStackOptions {
  /** Optional pre-created scratch database; if omitted and `inMemory` is false, creates and owns one. */
  db?: GameScratchDatabase;
  /** Explicit opt-in for non-PG unit checks only (never used by `.live-pg.test.ts`). */
  inMemory?: boolean;
  /** Optional question provider (defaults to game-api's `MockQuestionProvider`). */
  questionProvider?: QuestionProvider;
  /** Service caller id registered in `GAME_SERVICE_AUTH_CALLERS_JSON` (default `"realtime-game"`). */
  callerId?: string;
  /** Optional explicit pair credential for `callerId`. */
  credential?: string;
  /** Additional service callers to include in the Stage-1 registry (e.g. for negative caller tests). */
  extraCallers?: Record<string, string>;
  /** Expected JWT issuer (default `"https://kpss-os.local/auth/v1"`). */
  issuer?: string;
  /** Expected JWT audience (default `"authenticated"`). */
  audience?: string;
  /** Scratch DB prefix when `launchStack` creates its own database (default `"w12h"`). */
  dbPrefix?: string;
}

export interface StackServiceAuth {
  readonly callerId: string;
  readonly credential: string;
  readonly registryJson: string;
}

export interface LaunchedStack {
  readonly gameApiUrl: string;
  readonly serviceAuth: StackServiceAuth;
  readonly jwksPath: string;
  readonly issuer: string;
  readonly audience: string;
  readonly app: GameAppInstance;
  readonly db?: GameScratchDatabase;
  mint(sub: string, options?: { expiresInSec?: number }): Promise<string>;
  stop(): Promise<void>;
}

export async function launchStack(options: LaunchStackOptions = {}): Promise<LaunchedStack> {
  const callerId = options.callerId ?? "realtime-game";
  const credential = options.credential ?? `w12h-${randomBytes(16).toString("hex")}`;
  const issuer = options.issuer ?? "https://kpss-os.local/auth/v1";
  const audience = options.audience ?? "authenticated";

  const callersRegistry: Record<string, string> = {
    ...(options.extraCallers ?? {}),
    [callerId]: credential,
  };
  const registryJson = JSON.stringify(callersRegistry);

  const ownsDb = !options.inMemory && !options.db;
  const db = options.inMemory
    ? undefined
    : (options.db ?? (await createGameScratchDatabase(options.dbPrefix ?? "w12h")));

  const jwksDir = fs.mkdtempSync(path.join(os.tmpdir(), "w12-jwks-"));
  const jwksPath = path.join(jwksDir, "jwks.json");

  let app: GameAppInstance | undefined;
  try {
    const keyPair = await generateKeyPair("ES256");
    const publicJwk = await exportJWK(keyPair.publicKey);
    const kid = `w12-es256-${randomBytes(4).toString("hex")}`;
    publicJwk.kid = kid;
    publicJwk.use = "sig";
    publicJwk.alg = "ES256";

    const jwks: JSONWebKeySet = { keys: [publicJwk] };
    fs.writeFileSync(jwksPath, `${JSON.stringify(jwks, null, 2)}\n`, "utf8");

    const verifier = new SupabaseTokenVerifier({
      localJwks: jwks,
      expectedIssuer: issuer,
      expectedAudience: audience,
      algorithms: ["ES256"],
    });

    app = createGameApp({
      config: {
        port: 0,
        environment: "test",
        databaseUrl: db?.url,
        finalizeCommandEnabled: true,
        reserveCommandEnabled: true,
        serviceAuthCallersJson: registryJson,
      } as Record<string, unknown>,
      verifier,
      questionProvider: options.questionProvider,
    });

    const { port } = await app.server.listen(0, "127.0.0.1");
    const gameApiUrl = `http://127.0.0.1:${port}`;

    const mint = async (sub: string, mintOpts: { expiresInSec?: number } = {}): Promise<string> => {
      const expiresInSec = mintOpts.expiresInSec ?? 900;
      const nowSec = Math.floor(Date.now() / 1000);
      return new SignJWT({ role: "authenticated" })
        .setProtectedHeader({ alg: "ES256", kid, typ: "JWT" })
        .setSubject(sub)
        .setIssuer(issuer)
        .setAudience(audience)
        .setIssuedAt(nowSec)
        .setExpirationTime(nowSec + expiresInSec)
        .sign(keyPair.privateKey);
    };

    const stop = async (): Promise<void> => {
      try {
        await app?.close();
      } finally {
        fs.rmSync(jwksDir, { recursive: true, force: true });
        if (ownsDb && db) {
          await db.drop();
        }
      }
    };

    return {
      gameApiUrl,
      serviceAuth: {
        callerId,
        credential,
        registryJson,
      },
      jwksPath,
      issuer,
      audience,
      app,
      db,
      mint,
      stop,
    };
  } catch (err) {
    if (app) {
      await app.close().catch(() => undefined);
    }
    fs.rmSync(jwksDir, { recursive: true, force: true });
    if (ownsDb && db) {
      await db.drop().catch(() => undefined);
    }
    throw err;
  }
}
