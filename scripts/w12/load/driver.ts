/**
 * @fileoverview W12-L load/soak scenario driver (WAVE12_EXECUTION_BRIEF §4 "W12-L").
 *
 * Drives `connection-storm`, `steady-soak`, `cap-saturation`, and `drain-under-load` over either the Node 24
 * global `WebSocket` adapter (`createWebSocketTransport`) or the deterministic in-memory adapter
 * (`createInMemoryTransport`).
 */

import type { RealtimeGameServerMessage } from "../../../packages/contracts/src/realtime-game-protocol.js";
import { buildLoadReport, captureMemorySample, type MemorySample, type RealtimeLoadReport } from "./report.js";
import { DEFAULT_LOCAL_SCENARIOS, type LoadScenarioConfig, type LoadScenarioName } from "./scenarios.js";
import { createInMemoryTransport, type RealtimeClientConnection, type RealtimeLoadTransport } from "./transport.js";

export interface RunLoadScenarioOptions {
  url: string;
  token: string;
  transport: RealtimeLoadTransport;
  config: LoadScenarioConfig;
  messageTimeoutMs?: number;
}

interface SessionRunAccumulator {
  admitted: number;
  completed: number;
  rejectedOverloaded: number;
  rejectedDraining: number;
  inFlightLost: number;
  errors: number;
  handshakeMs: number[];
  answerResultMs: number[];
  finalizeMs: number[];
}

function emptyAccumulator(): SessionRunAccumulator {
  return {
    admitted: 0,
    completed: 0,
    rejectedOverloaded: 0,
    rejectedDraining: 0,
    inFlightLost: 0,
    errors: 0,
    handshakeMs: [],
    answerResultMs: [],
    finalizeMs: [],
  };
}

async function openAndHandshake(
  options: RunLoadScenarioOptions,
  acc: SessionRunAccumulator,
): Promise<{
  conn: RealtimeClientConnection;
  admitted: boolean;
  firstQuestionItemId?: string;
  itemCount: number;
}> {
  const timeoutMs = options.messageTimeoutMs ?? 5000;
  const conn = await options.transport.connect(options.url);
  const t0 = performance.now();
  conn.send({
    type: "hello",
    token: options.token,
    start: { mode: "hizli-tur", scope: { mode: "karisik" } },
  });

  const first: RealtimeGameServerMessage = await conn.nextMessage(timeoutMs);
  acc.handshakeMs.push(performance.now() - t0);

  if (first.type === "terminated") {
    if (first.outcome === "overloaded") acc.rejectedOverloaded += 1;
    else if (first.outcome === "draining") acc.rejectedDraining += 1;
    else acc.errors += 1;
    await conn.close();
    return { conn, admitted: false, itemCount: 0 };
  }

  if (first.type !== "welcome") {
    acc.errors += 1;
    await conn.close();
    return { conn, admitted: false, itemCount: 0 };
  }

  acc.admitted += 1;
  const q0 = await conn.nextMessage(timeoutMs);
  if (q0.type !== "question") {
    acc.errors += 1;
    await conn.close();
    return { conn, admitted: false, itemCount: first.itemCount };
  }

  return {
    conn,
    admitted: true,
    firstQuestionItemId: q0.item.itemId,
    itemCount: first.itemCount,
  };
}

async function finishAdmittedSession(
  conn: RealtimeClientConnection,
  firstQuestionItemId: string,
  expectedItems: number,
  timeoutMs: number,
  acc: SessionRunAccumulator,
): Promise<void> {
  let currentItemId: string | undefined = firstQuestionItemId;
  let seq = 1;
  let lastAnswerAt = performance.now();

  try {
    while (currentItemId && seq <= expectedItems) {
      lastAnswerAt = performance.now();
      conn.send({
        type: "answer",
        itemId: currentItemId,
        choiceIndex: 1,
        clientSeq: seq,
      });

      const res = await conn.nextMessage(timeoutMs);
      acc.answerResultMs.push(performance.now() - lastAnswerAt);
      if (res.type !== "answer-result") {
        acc.errors += 1;
        acc.inFlightLost += 1;
        return;
      }

      seq += 1;
      if (seq <= expectedItems) {
        const nextQ = await conn.nextMessage(timeoutMs);
        if (nextQ.type !== "question") {
          acc.errors += 1;
          acc.inFlightLost += 1;
          return;
        }
        currentItemId = nextQ.item.itemId;
      } else {
        currentItemId = undefined;
      }
    }

    // Wait for finalize confirmation + finished termination
    let sawConfirmed = false;
    let sawFinished = false;
    while (!sawFinished) {
      const msg = await conn.nextMessage(timeoutMs);
      if (msg.type === "finalize-status") {
        if (msg.state === "confirmed") {
          sawConfirmed = true;
          acc.finalizeMs.push(performance.now() - lastAnswerAt);
        } else if (msg.state === "rejected") {
          acc.errors += 1;
          acc.inFlightLost += 1;
          return;
        }
      } else if (msg.type === "terminated") {
        if (msg.outcome === "finished") {
          sawFinished = true;
          if (!sawConfirmed) acc.finalizeMs.push(performance.now() - lastAnswerAt);
          acc.completed += 1;
        } else {
          acc.errors += 1;
          acc.inFlightLost += 1;
          return;
        }
      } else if (msg.type === "error") {
        acc.errors += 1;
        acc.inFlightLost += 1;
        return;
      }
    }
  } catch {
    acc.errors += 1;
    acc.inFlightLost += 1;
  } finally {
    await conn.close();
  }
}

async function runSingleSession(options: RunLoadScenarioOptions, acc: SessionRunAccumulator): Promise<void> {
  const timeoutMs = options.messageTimeoutMs ?? 5000;
  const started = await openAndHandshake(options, acc);
  if (!started.admitted || !started.firstQuestionItemId) return;
  await finishAdmittedSession(started.conn, started.firstQuestionItemId, started.itemCount, timeoutMs, acc);
}

/**
 * Executes one W12-L load/soak scenario and returns a structured `RealtimeLoadReport`.
 */
export async function runLoadScenario(options: RunLoadScenarioOptions): Promise<RealtimeLoadReport> {
  const startedAt = performance.now();
  const acc = emptyAccumulator();
  const memorySamples: MemorySample[] = [captureMemorySample()];
  const timeoutMs = options.messageTimeoutMs ?? 5000;
  const cfg = options.config;
  let totalAttempts = 0;

  if (cfg.scenario === "connection-storm") {
    totalAttempts = cfg.concurrency;
    await Promise.all(Array.from({ length: cfg.concurrency }, () => runSingleSession(options, acc)));
  } else if (cfg.scenario === "steady-soak") {
    totalAttempts = cfg.concurrency * cfg.roundsPerWorker;
    const sampler = setInterval(() => {
      memorySamples.push(captureMemorySample());
    }, Math.max(5, cfg.memorySampleIntervalMs));
    try {
      await Promise.all(
        Array.from({ length: cfg.concurrency }, async () => {
          for (let r = 0; r < cfg.roundsPerWorker; r++) {
            await runSingleSession(options, acc);
          }
        }),
      );
    } finally {
      clearInterval(sampler);
    }
  } else if (cfg.scenario === "cap-saturation") {
    totalAttempts = cfg.totalConnections;
    // Open all `totalConnections` handshakes concurrently BEFORE completing them so cap enforcement saturates deterministically.
    const handshakes = await Promise.all(
      Array.from({ length: cfg.totalConnections }, () => openAndHandshake(options, acc)),
    );
    memorySamples.push(captureMemorySample());
    await Promise.all(
      handshakes.map((h) =>
        h.admitted && h.firstQuestionItemId
          ? finishAdmittedSession(h.conn, h.firstQuestionItemId, h.itemCount, timeoutMs, acc)
          : Promise.resolve(),
      ),
    );
  } else if (cfg.scenario === "drain-under-load") {
    totalAttempts = cfg.inFlightSessions + cfg.postDrainAttempts;
    const inFlight = await Promise.all(
      Array.from({ length: cfg.inFlightSessions }, () => openAndHandshake(options, acc)),
    );
    options.transport.beginDrain?.();
    memorySamples.push(captureMemorySample());

    const postDrainPromise = Promise.all(
      Array.from({ length: cfg.postDrainAttempts }, () => runSingleSession(options, acc)),
    );
    const inFlightPromise = Promise.all(
      inFlight.map((h) =>
        h.admitted && h.firstQuestionItemId
          ? finishAdmittedSession(h.conn, h.firstQuestionItemId, h.itemCount, timeoutMs, acc)
          : Promise.resolve(),
      ),
    );
    await Promise.all([postDrainPromise, inFlightPromise]);
  }

  memorySamples.push(captureMemorySample());
  const durationMs = performance.now() - startedAt;

  return buildLoadReport({
    scenario: cfg.scenario,
    transportKind: options.transport.kind,
    durationMs,
    config: cfg,
    counts: {
      totalAttempts,
      admitted: acc.admitted,
      completed: acc.completed,
      rejectedOverloaded: acc.rejectedOverloaded,
      rejectedDraining: acc.rejectedDraining,
      inFlightLost: acc.inFlightLost,
      errors: acc.errors,
    },
    handshakeMs: acc.handshakeMs,
    answerResultMs: acc.answerResultMs,
    finalizeMs: acc.finalizeMs,
    memorySamples,
  });
}

/** Convenience helper to run all 4 scenarios in memory at configured scale. */
export async function runInMemoryLoadSuite(
  overrides: Partial<Record<LoadScenarioName, LoadScenarioConfig>> = {},
): Promise<Record<LoadScenarioName, RealtimeLoadReport>> {
  const names: LoadScenarioName[] = ["connection-storm", "steady-soak", "cap-saturation", "drain-under-load"];
  const results = {} as Record<LoadScenarioName, RealtimeLoadReport>;
  for (const name of names) {
    const config = overrides[name] ?? DEFAULT_LOCAL_SCENARIOS[name];
    const perNodeCap = config.scenario === "cap-saturation" ? config.perNodeCap : 100;
    const transport = createInMemoryTransport({
      perNodeCap,
      itemsPerSession: config.itemsPerSession,
    });
    results[name] = await runLoadScenario({
      url: "ws://127.0.0.1:0/ws",
      token: "synthetic-load-bearer-jwt",
      transport,
      config,
    });
  }
  return results;
}
