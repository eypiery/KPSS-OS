/**
 * W12-G tests 1 & 10 — `GAME_RESERVE_COMMAND_ENABLED` defaults to off and is read ONLY in `src/config.ts`
 * (WAVE12_EXECUTION_BRIEF §4 "W12-G" tests 1, 10).
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { describe, it, expect, afterEach } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import { createGameApp, type GameAppInstance } from "../app.js";
import { loadConfig } from "../config.js";
import { INTERNAL_RESERVE_ROUTE } from "../routes/internal-reserve.js";

const USER_ID = "7d100000-0000-4000-8000-000000000001";
const USER_TOKEN = "w12g-flag-off-user-token";
const CALLER = "realtime-game";
const CREDENTIAL = "w12g-flag-off-credential";
const REGISTRY = JSON.stringify({ [CALLER]: CREDENTIAL });

function collectNonTestTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules" || entry.name === "dist") continue;
      out.push(...collectNonTestTsFiles(abs));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      out.push(abs);
    }
  }
  return out;
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

describe("W12-G tests 1 & 10 — reserve command flag defaults off and is read only in config.ts", () => {
  let app: GameAppInstance | undefined;

  afterEach(async () => {
    if (app) await app.close();
    app = undefined;
  });

  it("(1a) loadConfig() leaves reserveCommandEnabled false unless GAME_RESERVE_COMMAND_ENABLED === '1'", () => {
    const saved = process.env.GAME_RESERVE_COMMAND_ENABLED;
    try {
      delete process.env.GAME_RESERVE_COMMAND_ENABLED;
      expect((loadConfig() as unknown as { reserveCommandEnabled: boolean }).reserveCommandEnabled).toBe(false);

      for (const value of ["true", "0", "yes", " 1", "on", ""]) {
        process.env.GAME_RESERVE_COMMAND_ENABLED = value;
        expect((loadConfig() as unknown as { reserveCommandEnabled: boolean }).reserveCommandEnabled).toBe(false);
      }

      process.env.GAME_RESERVE_COMMAND_ENABLED = "1";
      expect((loadConfig() as unknown as { reserveCommandEnabled: boolean }).reserveCommandEnabled).toBe(true);
    } finally {
      if (saved === undefined) delete process.env.GAME_RESERVE_COMMAND_ENABLED;
      else process.env.GAME_RESERVE_COMMAND_ENABLED = saved;
    }
  });

  it("(1b) flag off -> POST /v1/internal/game/realtime-sessions is not registered (404) even with valid credentials", async () => {
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(USER_TOKEN, {
      sub: USER_ID,
      email: "learner@kpss.test",
      role: "authenticated",
    });

    app = createGameApp({
      config: {
        port: 0,
        environment: "test",
        serviceAuthCallersJson: REGISTRY,
        reserveCommandEnabled: false,
      } as Record<string, unknown>,
      verifier,
    });
    const { port } = await app.server.listen(0, "127.0.0.1");

    const res = await fetch(`http://127.0.0.1:${port}${INTERNAL_RESERVE_ROUTE}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-caller": CALLER,
        "x-service-auth": CREDENTIAL,
        Authorization: `Bearer ${USER_TOKEN}`,
      },
      body: JSON.stringify({
        reserveRequestId: randomUUID(),
        mode: "hizli-tur",
        scope: { mode: "karisik" },
      }),
    });

    expect(res.status).toBe(404);
  });

  it("(10) GAME_RESERVE_COMMAND_ENABLED is read only in services/game-api/src/config.ts", () => {
    const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const files = collectNonTestTsFiles(srcRoot);
    const readers = files
      .filter((file) => stripComments(readFileSync(file, "utf8")).includes("GAME_RESERVE_COMMAND_ENABLED"))
      .map((file) => path.relative(srcRoot, file).replace(/\\/g, "/"));

    expect(readers).toEqual(["config.ts"]);
  });
});
