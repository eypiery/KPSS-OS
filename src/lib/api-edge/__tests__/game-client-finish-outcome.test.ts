/**
 * W11-G — `GameServiceClient.finishSessionOutcome` (WAVE11_EXECUTION_BRIEF D-W11-13 "Pending confirmation", §4 W11-G
 * test 12). A timeout, connection error or 5xx is `pending_confirmation` (never a success); a 4xx is `rejected` with
 * the finalization failure code; a 200 is `finished`. The existing `finishSession` still returns `null` on any failure.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { TestTokenVerifier } from "@kpss/service-core";
import type { StartGameSessionResponse } from "@kpss/contracts";
import { GameServiceClient } from "../game-client.js";
import { createGameApp, type GameAppInstance } from "../../../../services/game-api/src/app.js";

type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => void;

async function stubServer(handler: Handler): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

const SESSION = "7f000000-0000-4000-8000-000000000001";
const CORRELATION = "w11g-client-test";

describe("W11-G GameServiceClient.finishSessionOutcome", () => {
  const stubs: Array<{ close: () => Promise<void> }> = [];

  afterAll(async () => {
    await Promise.all(stubs.map((s) => s.close()));
  });

  async function stub(handler: Handler) {
    const s = await stubServer(handler);
    stubs.push(s);
    return new GameServiceClient({ baseUrl: s.url, timeoutMs: 300 });
  }

  it("timeout → pending_confirmation (retryable); finishSession → null", async () => {
    const client = await stub(() => {
      /* never answers */
    });
    expect(await client.finishSessionOutcome("tok", SESSION, CORRELATION)).toEqual({
      status: "pending_confirmation",
      retryable: true,
    });
    expect(await client.finishSession("tok", SESSION, CORRELATION)).toBeNull();
  });

  it("ECONNREFUSED → pending_confirmation (retryable); finishSession → null", async () => {
    const closed = await stubServer(() => undefined);
    await closed.close();
    const client = new GameServiceClient({ baseUrl: closed.url, timeoutMs: 300 });
    expect(await client.finishSessionOutcome("tok", SESSION, CORRELATION)).toEqual({
      status: "pending_confirmation",
      retryable: true,
    });
    expect(await client.finishSession("tok", SESSION, CORRELATION)).toBeNull();
  });

  it("503 → pending_confirmation (retryable); finishSession → null", async () => {
    const client = await stub((_req, res) => {
      res.statusCode = 503;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ success: false, error: { code: "SERVICE_UNAVAILABLE" } }));
    });
    expect(await client.finishSessionOutcome("tok", SESSION, CORRELATION)).toEqual({
      status: "pending_confirmation",
      retryable: true,
    });
    expect(await client.finishSession("tok", SESSION, CORRELATION)).toBeNull();
  });

  it("409 FINALIZATION_CONFLICT → rejected with the failure code; finishSession → null", async () => {
    const client = await stub((_req, res) => {
      res.statusCode = 409;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          success: false,
          error: {
            code: "CONFLICT",
            message: "Session is already finalized at version 1.",
            statusCode: 409,
            failure: { code: "FINALIZATION_CONFLICT", message: "Session is already finalized at version 1.", storedVersion: 1 },
          },
        })
      );
    });
    expect(await client.finishSessionOutcome("tok", SESSION, CORRELATION)).toEqual({
      status: "rejected",
      httpStatus: 409,
      code: "FINALIZATION_CONFLICT",
    });
    expect(await client.finishSession("tok", SESSION, CORRELATION)).toBeNull();
  });

  it("a 4xx without a failure detail → rejected with the generic code; an unreadable 4xx body → no code", async () => {
    const generic = await stub((_req, res) => {
      res.statusCode = 403;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ success: false, error: { code: "FORBIDDEN" } }));
    });
    expect(await generic.finishSessionOutcome("tok", SESSION, CORRELATION)).toEqual({
      status: "rejected",
      httpStatus: 403,
      code: "FORBIDDEN",
    });
    const opaque = await stub((_req, res) => {
      res.statusCode = 404;
      res.end("not json");
    });
    expect(await opaque.finishSessionOutcome("tok", SESSION, CORRELATION)).toEqual({ status: "rejected", httpStatus: 404 });
  });

  describe("against a real game-api", () => {
    let app: GameAppInstance;
    let client: GameServiceClient;
    const TOKEN = "w11g-client-token";

    beforeAll(async () => {
      const verifier = new TestTokenVerifier();
      verifier.registerMockToken(TOKEN, {
        sub: "7f000000-0000-4000-8000-0000000000aa",
        email: "w11g-client@kpss.test",
        role: "authenticated",
      });
      app = createGameApp({ config: { port: 0, environment: "test" }, verifier });
      const { port } = await app.server.listen(0);
      client = new GameServiceClient({ baseUrl: `http://localhost:${port}`, timeoutMs: 2000 });
    });

    afterAll(async () => {
      await app.close();
    });

    it("200 → finished with the FinishGameSessionResponse; a replay is finished with the same result", async () => {
      const started = (await client.startSession(TOKEN, { scope: { mode: "karisik" } }, CORRELATION)) as StartGameSessionResponse;
      expect(started).not.toBeNull();
      const first = await client.finishSessionOutcome(TOKEN, started.sessionId, CORRELATION);
      expect(first.status).toBe("finished");
      const second = await client.finishSessionOutcome(TOKEN, started.sessionId, CORRELATION);
      expect(second).toEqual(first);
      if (first.status === "finished") {
        expect(first.data.sessionId).toBe(started.sessionId);
        expect(first.data.status).toBe("completed");
      }
    });

    it("an unknown session → rejected 404", async () => {
      expect(await client.finishSessionOutcome(TOKEN, SESSION, CORRELATION)).toMatchObject({
        status: "rejected",
        httpStatus: 404,
      });
    });
  });
});
