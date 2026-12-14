/**
 * @fileoverview W12-L transport-free self-test for the load/soak driver
 * (WAVE12_EXECUTION_BRIEF §4 "W12-L").
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runInMemoryLoadSuite, runLoadScenario } from "../../../../../scripts/w12/load/driver.js";
import { O36_ROW_11_FINALIZE_P95_MAX_MS } from "../../../../../scripts/w12/load/report.js";
import { assertSafeWebSocketUrl, createInMemoryTransport, createWebSocketTransport } from "../../../../../scripts/w12/load/transport.js";

describe("W12-L — realtime game load/soak driver (transport-free self-test)", () => {
  it("runs all four scenarios in memory and produces complete report fields with §O36 row 11 finalize threshold", async () => {
    const reports = await runInMemoryLoadSuite();
    for (const name of ["connection-storm", "steady-soak", "cap-saturation", "drain-under-load"] as const) {
      const r = reports[name];
      expect(r.schemaVersion).toBe("w12-load-report.v1");
      expect(r.scenario).toBe(name);
      expect(r.transportKind).toBe("in-memory");
      expect(r.durationMs).toBeGreaterThanOrEqual(0);
      expect(r.counts.totalAttempts).toBeGreaterThan(0);
      expect(r.counts.errors).toBe(0);
      expect(r.counts.inFlightLost).toBe(0);
      expect(r.latenciesMs.handshake.count).toBe(r.counts.totalAttempts);
      expect(r.latenciesMs.answerResult.count).toBeGreaterThan(0);
      expect(r.latenciesMs.finalize.count).toBe(r.counts.completed);
      expect(r.memory.samples.length).toBeGreaterThanOrEqual(2);
      expect(r.memory.peakRssBytes).toBeGreaterThan(0);
      expect(r.thresholds.finalizeP95MaxMs).toBe(O36_ROW_11_FINALIZE_P95_MAX_MS);
      expect(r.thresholds.handshakeP95MaxMs).toBeNull();
      expect(r.thresholds.answerResultP95MaxMs).toBeNull();
      expect(r.finalizeSloObservedWithinO36Row11).toBe(true);
    }

    const evidenceDir = process.env.W12_L_EVIDENCE_DIR;
    if (evidenceDir && evidenceDir.trim().length > 0) {
      fs.mkdirSync(evidenceDir, { recursive: true });
      const suiteReport = {
        schema: "kpss.w12l-load-suite.v1",
        generatedAt: new Date().toISOString(),
        transportKind: "in-memory" as const,
        scenarios: reports,
      };
      fs.writeFileSync(
        path.join(evidenceDir, "w12-load-report.json"),
        `${JSON.stringify(suiteReport, null, 2)}\n`,
        "utf8",
      );
    }
  });

  it("cap-saturation yields exactly `total - cap` overloaded terminations", async () => {
    const total = 15;
    const cap = 6;
    const transport = createInMemoryTransport({ perNodeCap: cap, itemsPerSession: 3 });
    const report = await runLoadScenario({
      url: "ws://127.0.0.1:8080/ws",
      token: "synthetic-bearer-jwt",
      transport,
      config: {
        scenario: "cap-saturation",
        totalConnections: total,
        perNodeCap: cap,
        itemsPerSession: 3,
      },
    });
    expect(report.counts.admitted).toBe(cap);
    expect(report.counts.completed).toBe(cap);
    expect(report.counts.rejectedOverloaded).toBe(total - cap);
    expect(report.counts.errors).toBe(0);
  });

  it("drain-under-load completes every in-flight session with zero loss and rejects post-drain hellos as draining", async () => {
    const inFlight = 7;
    const postDrain = 5;
    const transport = createInMemoryTransport({ perNodeCap: 50, itemsPerSession: 3 });
    const report = await runLoadScenario({
      url: "ws://127.0.0.1:8080/ws",
      token: "synthetic-bearer-jwt",
      transport,
      config: {
        scenario: "drain-under-load",
        inFlightSessions: inFlight,
        postDrainAttempts: postDrain,
        itemsPerSession: 3,
      },
    });
    expect(report.counts.admitted).toBe(inFlight);
    expect(report.counts.completed).toBe(inFlight);
    expect(report.counts.inFlightLost).toBe(0);
    expect(report.counts.rejectedDraining).toBe(postDrain);
    expect(report.counts.errors).toBe(0);
  });

  it("WebSocket adapter refuses any URL carrying a token in its query string (§RT14)", async () => {
    const wsTransport = createWebSocketTransport();
    const badUrls = [
      "ws://127.0.0.1:8080/ws?token=abc",
      "wss://game.example.test/ws?access_token=xyz",
      "ws://127.0.0.1:8080/ws?foo=1&bearer=secret",
      "ws://127.0.0.1:8080/ws?JWT=abc",
      "ws://user:pass@127.0.0.1:8080/ws",
      "http://127.0.0.1:8080/ws",
    ];
    for (const url of badUrls) {
      expect(() => assertSafeWebSocketUrl(url), url).toThrow();
      await expect(wsTransport.connect(url)).rejects.toThrow();
    }
    expect(() => assertSafeWebSocketUrl("ws://127.0.0.1:8080/ws")).not.toThrow();
    expect(() => assertSafeWebSocketUrl("wss://game.example.test/ws?mode=hizli-tur")).not.toThrow();
  });
});
