import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { GameServiceClient } from "../game-client.js";
import { createGameApp, type GameAppInstance } from "../../../../services/game-api/src/app.js";

describe("API Edge: Game Service Client & Failure Isolation", () => {
  let app: GameAppInstance;
  let serverPort: number;

  beforeAll(async () => {
    app = createGameApp({ port: 0, environment: "test" });
    const { port } = await app.server.listen(0);
    serverPort = port;
  });

  afterAll(async () => {
    await app.server.close();
  });

  it("fetches metadata successfully when Game API is online", async () => {
    const client = new GameServiceClient({
      baseUrl: `http://localhost:${serverPort}`,
      timeoutMs: 1000,
    });

    const meta = await client.getMeta("req-client-1");
    expect(meta).not.toBeNull();
    expect(meta?.service).toBe("kpss-game-api");
    expect(meta?.version).toBe("0.1.0");
  });

  it("checks liveness successfully when Game API is online", async () => {
    const client = new GameServiceClient({
      baseUrl: `http://localhost:${serverPort}`,
      timeoutMs: 1000,
    });

    const live = await client.checkLive();
    expect(live).not.toBeNull();
    expect(live?.status).toBe("ok");
  });

  it("failure isolation: returns null safely without throwing when Game API is offline / unreachable", async () => {
    // Port 59999 is intentionally unused / closed
    const offlineClient = new GameServiceClient({
      baseUrl: "http://127.0.0.1:59999",
      timeoutMs: 200,
    });

    const meta = await offlineClient.getMeta("req-offline-test");
    expect(meta).toBeNull();

    const live = await offlineClient.checkLive();
    expect(live).toBeNull();
  });

  it("executeSafe returns fallback value on upstream failure", async () => {
    const offlineClient = new GameServiceClient({
      baseUrl: "http://127.0.0.1:59999",
      timeoutMs: 100,
    });

    const result = await offlineClient.executeSafe(async () => {
      const data = await offlineClient.getMeta();
      if (!data) throw new Error("Offline");
      return data.version;
    }, "0.0.0-fallback");

    expect(result).toBe("0.0.0-fallback");
  });
});
