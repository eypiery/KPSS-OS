/**
 * @fileoverview W12-S — Deterministic session scenario builder & golden generator
 * (WAVE12_EXECUTION_BRIEF §3.5 "W12-S", §4 "W12-S" test 11).
 *
 * Writes `contracts/conformance/realtime-game.session-scenarios.v1.golden.json` ONLY when executed as a CLI script
 * (`npx tsx src/test/w12-realtime/scenarios/build-scenarios.ts`). Tests import `buildScenarioGolden()` /
 * `serializeScenarioGolden()` read-only and never write to disk.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  computeEvidenceDigest,
  createModelState,
  hashResumeToken,
  step,
  type GameCoreReserveRealtimeSessionResponse,
  type ModelConfig,
  type ModelEffect,
  type ModelInput,
  type ModelOutput,
  type RealtimeGameCheckpoint,
} from "../model/index.js";

function toPosixPath(p: string): string {
  return p.replace(/\\/g, "/");
}

export interface ScenarioStep {
  readonly nowMs: number;
  readonly input: ModelInput;
}

export interface ScenarioDefinition {
  readonly name: string;
  readonly description: string;
  readonly config: ModelConfig;
  readonly initialCheckpoints: readonly RealtimeGameCheckpoint[];
  readonly steps: readonly ScenarioStep[];
}

export interface ScenarioExpectation {
  readonly outputs: readonly ModelOutput[];
  readonly effects: readonly ModelEffect[];
  readonly finalizeBodies: readonly unknown[];
  readonly evidenceDigests: readonly string[];
  readonly finalAdvisoryScore: number | null;
  readonly finalSessionStatus: string | null;
  readonly terminatedOutcomes: readonly string[];
  readonly tombstoneSessionIds: readonly string[];
}

export interface SessionScenarioEntry {
  readonly name: string;
  readonly description: string;
  readonly config: ModelConfig;
  readonly initialCheckpoints: readonly RealtimeGameCheckpoint[];
  readonly steps: readonly ScenarioStep[];
  readonly expect: ScenarioExpectation;
}

export interface SessionScenarioGolden {
  readonly contract: "realtime-game.session-scenarios";
  readonly contractVersion: 1;
  readonly note: string;
  readonly scenarios: readonly SessionScenarioEntry[];
}

const BASE_TIME_MS = Date.parse("2026-11-20T12:00:00.000Z");
const EXPIRES_AT_ISO = "2026-11-20T12:30:00.000Z";
const USER_1 = "00000000-0000-4000-8000-000000001201";
const USER_2 = "00000000-0000-4000-8000-000000001202";
const SESSION_1 = "00000000-0000-4000-8000-0000000c1201";
const SESSION_2 = "00000000-0000-4000-8000-0000000c1202";
const SESSION_3 = "00000000-0000-4000-8000-0000000c1203";

const DEFAULT_CFG: ModelConfig = {
  nodeId: "node-1",
  perNodeCap: 10,
  handshakeDeadlineMs: 5000,
  gracePeriodMs: 30000,
  leaseTtlMs: 15000,
  maxAnswers: 200,
};

function makeReserveResponse(
  sessionId: string,
  itemCount = 3,
  expiresAt = EXPIRES_AT_ISO,
): GameCoreReserveRealtimeSessionResponse {
  return {
    sessionId,
    expiresAt,
    mode: "hizli-tur",
    scope: { mode: "ders", subjectSlug: "tarih" },
    scopeLabel: "TARIH Turu",
    items: Array.from({ length: itemCount }, (_, i) => ({
      itemId: `hizli-tur:tarih:item-0${i + 1}`,
      questionId: `q-tarih-0${i + 1}`,
      subjectSlug: "tarih",
      subjectLabel: "Tarih",
      topicSlug: "tbmm",
      topicTitle: "I. TBMM Dönemi",
      sectionTitle: "Yasama Yetkisi",
      prompt: `Soru #${i + 1}`,
      options: ["1919", "1920", "1921", "1922"],
      shape: "yil",
      timeLimitMs: 15000,
      href: "/notlar/tarih/tbmm",
      serverAnswerKey: { correctIndex: 1 },
    })),
  };
}

/** Replays a scenario definition purely through `step` and derives expected outputs/effects. */
export function replayScenario(def: ScenarioDefinition): ScenarioExpectation {
  let state = createModelState(def.config, def.initialCheckpoints);
  const outputs: ModelOutput[] = [];
  const effects: ModelEffect[] = [];

  for (const s of def.steps) {
    const res = step(state, s.input, s.nowMs);
    state = res.state;
    outputs.push(...res.outputs);
    effects.push(...res.effects);
  }

  const finalizeEffects = effects.filter(
    (e): e is Extract<ModelEffect, { type: "finalize" }> => e.type === "finalize",
  );
  const finalizeBodies = finalizeEffects.map((e) => e.body);
  const evidenceDigests = finalizeEffects.map((e) => computeEvidenceDigest(e.body.evidence));

  const sessions = Object.values(state.sessions);
  const lastSession = sessions.length > 0 ? sessions[sessions.length - 1]! : null;
  const terminatedOutcomes = outputs
    .filter(
      (o): o is Extract<ModelOutput, { kind: "message" }> & { message: { type: "terminated" } } =>
        o.kind === "message" && o.message.type === "terminated",
    )
    .map((o) => o.message.outcome);

  const tombstoneSessionIds = effects
    .filter((e): e is Extract<ModelEffect, { type: "write-tombstone" }> => e.type === "write-tombstone")
    .map((e) => e.sessionId);

  return {
    outputs,
    effects,
    finalizeBodies,
    evidenceDigests,
    finalAdvisoryScore: lastSession ? lastSession.score : null,
    finalSessionStatus: lastSession ? lastSession.status : null,
    terminatedOutcomes,
    tombstoneSessionIds,
  };
}

function buildScenarioDefinitions(): ScenarioDefinition[] {
  const resumeToken1 = "rtok_00000001_0000000000004000";
  const reserveReqId1 = "00000000-0000-4000-9000-000000000001";
  const reserveReqId2 = "00000000-0000-4000-9000-000000000002";

  const activeCheckpoint: RealtimeGameCheckpoint = {
    sessionId: SESSION_1,
    userId: USER_1,
    mode: "hizli-tur",
    scope: { mode: "ders", subjectSlug: "tarih" },
    scopeLabel: "TARIH Turu",
    resumeTokenHash: hashResumeToken(resumeToken1),
    expiresAt: EXPIRES_AT_ISO,
    checkpointedAt: new Date(BASE_TIME_MS + 1000).toISOString(),
    currentIndex: 1,
    combo: 1,
    score: 100,
    items: makeReserveResponse(SESSION_1, 3).items.map((item) => ({
      itemId: item.itemId,
      questionId: item.questionId,
      subjectSlug: item.subjectSlug,
      subjectLabel: item.subjectLabel,
      topicSlug: item.topicSlug,
      topicTitle: item.topicTitle,
      sectionTitle: item.sectionTitle,
      prompt: item.prompt,
      options: item.options,
      correctIndex: item.serverAnswerKey.correctIndex,
      shape: item.shape,
      timeLimitMs: item.timeLimitMs,
      href: item.href,
    })),
    evidence: {
      answers: [{ itemId: "hizli-tur:tarih:item-01", selectedIndex: 1, elapsedMs: 1000 }],
    },
    status: "active",
  };

  return [
    {
      name: "happy-path-full-finish",
      description: "Valid hello -> reserve -> 3 answers (right, wrong, right) -> finalize v1 confirmed -> finished.",
      config: DEFAULT_CFG,
      initialCheckpoints: [],
      steps: [
        { nowMs: BASE_TIME_MS, input: { type: "connect", connectionId: "c1" } },
        {
          nowMs: BASE_TIME_MS + 50,
          input: {
            type: "client-message",
            connectionId: "c1",
            message: { type: "hello", token: `valid:${USER_1}`, start: { mode: "hizli-tur", scope: { mode: "ders", subjectSlug: "tarih" } } },
          },
        },
        {
          nowMs: BASE_TIME_MS + 100,
          input: {
            type: "reserve-response",
            connectionId: "c1",
            reserveRequestId: reserveReqId1,
            ok: true,
            response: makeReserveResponse(SESSION_1, 3),
          },
        },
        {
          nowMs: BASE_TIME_MS + 1100,
          input: { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "hizli-tur:tarih:item-01", choiceIndex: 1, clientSeq: 1 } },
        },
        {
          nowMs: BASE_TIME_MS + 2100,
          input: { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "hizli-tur:tarih:item-02", choiceIndex: 0, clientSeq: 2 } },
        },
        {
          nowMs: BASE_TIME_MS + 3100,
          input: { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "hizli-tur:tarih:item-03", choiceIndex: 1, clientSeq: 3 } },
        },
        {
          nowMs: BASE_TIME_MS + 3200,
          input: { type: "finalize-response", sessionId: SESSION_1, ok: true, status: "COMMITTED" },
        },
      ],
    },
    {
      name: "invalid-token-rejected",
      description: "Hello with rejected bearer ends connection immediately with no session state and no reserve effect.",
      config: DEFAULT_CFG,
      initialCheckpoints: [],
      steps: [
        { nowMs: BASE_TIME_MS, input: { type: "connect", connectionId: "c1" } },
        {
          nowMs: BASE_TIME_MS + 10,
          input: {
            type: "client-message",
            connectionId: "c1",
            message: { type: "hello", token: "invalid:bad-jwt", start: { mode: "hizli-tur", scope: { mode: "karisik" } } },
          },
        },
      ],
    },
    {
      name: "handshake-deadline-timeout",
      description: "Connection that sends no hello/resume before handshakeDeadlineMs terminates with protocol-error.",
      config: DEFAULT_CFG,
      initialCheckpoints: [],
      steps: [
        { nowMs: BASE_TIME_MS, input: { type: "connect", connectionId: "c1" } },
        { nowMs: BASE_TIME_MS + 5001, input: { type: "tick" } },
      ],
    },
    {
      name: "replayed-reserve-response-idempotent",
      description: "Replayed reserve-response emits welcome exactly once.",
      config: DEFAULT_CFG,
      initialCheckpoints: [],
      steps: [
        { nowMs: BASE_TIME_MS, input: { type: "connect", connectionId: "c1" } },
        {
          nowMs: BASE_TIME_MS + 20,
          input: {
            type: "client-message",
            connectionId: "c1",
            message: { type: "hello", token: `valid:${USER_1}`, start: { mode: "hizli-tur", scope: { mode: "ders", subjectSlug: "tarih" } } },
          },
        },
        {
          nowMs: BASE_TIME_MS + 40,
          input: { type: "reserve-response", connectionId: "c1", reserveRequestId: reserveReqId1, ok: true, response: makeReserveResponse(SESSION_1, 2) },
        },
        {
          nowMs: BASE_TIME_MS + 60,
          input: { type: "reserve-response", connectionId: "c1", reserveRequestId: reserveReqId1, ok: true, response: makeReserveResponse(SESSION_1, 2) },
        },
      ],
    },
    {
      name: "resume-identity-mismatch",
      description: "Resume whose verified sub != checkpoint userId terminates immediately with identity-mismatch and no further output.",
      config: { ...DEFAULT_CFG, nodeId: "node-2" },
      initialCheckpoints: [activeCheckpoint],
      steps: [
        { nowMs: BASE_TIME_MS + 2000, input: { type: "connect", connectionId: "c2" } },
        {
          nowMs: BASE_TIME_MS + 2050,
          input: {
            type: "client-message",
            connectionId: "c2",
            message: { type: "resume", token: `valid:${USER_2}`, sessionId: SESSION_1, resumeToken: resumeToken1 },
          },
        },
      ],
    },
    {
      name: "resume-stale-token-refused",
      description: "Resume with mismatched resumeToken is refused.",
      config: { ...DEFAULT_CFG, nodeId: "node-2" },
      initialCheckpoints: [activeCheckpoint],
      steps: [
        { nowMs: BASE_TIME_MS + 2000, input: { type: "connect", connectionId: "c2" } },
        {
          nowMs: BASE_TIME_MS + 2050,
          input: {
            type: "client-message",
            connectionId: "c2",
            message: { type: "resume", token: `valid:${USER_1}`, sessionId: SESSION_1, resumeToken: "rtok_wrong_token_0000000000000000" },
          },
        },
      ],
    },
    {
      name: "duplicate-answer-rejected",
      description: "Second answer for same itemId is rejected with error while evidence preserves acceptance order.",
      config: DEFAULT_CFG,
      initialCheckpoints: [],
      steps: [
        { nowMs: BASE_TIME_MS, input: { type: "connect", connectionId: "c1" } },
        {
          nowMs: BASE_TIME_MS + 20,
          input: {
            type: "client-message",
            connectionId: "c1",
            message: { type: "hello", token: `valid:${USER_1}`, start: { mode: "hizli-tur", scope: { mode: "ders", subjectSlug: "tarih" } } },
          },
        },
        {
          nowMs: BASE_TIME_MS + 40,
          input: { type: "reserve-response", connectionId: "c1", reserveRequestId: reserveReqId1, ok: true, response: makeReserveResponse(SESSION_1, 2) },
        },
        {
          nowMs: BASE_TIME_MS + 500,
          input: { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "hizli-tur:tarih:item-01", choiceIndex: 1, clientSeq: 1 } },
        },
        {
          nowMs: BASE_TIME_MS + 600,
          input: { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "hizli-tur:tarih:item-01", choiceIndex: 2, clientSeq: 2 } },
        },
      ],
    },
    {
      name: "rebind-missing-checkpoint-safe-terminated",
      description: "Rebind when no checkpoint exists yields terminated{safe-terminated}, tombstone effect, and zero finalize effects (D-W12-8).",
      config: { ...DEFAULT_CFG, nodeId: "node-2" },
      initialCheckpoints: [],
      steps: [
        { nowMs: BASE_TIME_MS + 40000, input: { type: "connect", connectionId: "c2" } },
        {
          nowMs: BASE_TIME_MS + 40010,
          input: {
            type: "client-message",
            connectionId: "c2",
            message: { type: "resume", token: `valid:${USER_1}`, sessionId: SESSION_1, resumeToken: resumeToken1 },
          },
        },
      ],
    },
    {
      name: "cap-saturation-overloaded",
      description: "With perNodeCap = 1, second hello terminates with overloaded while existing session finishes cleanly.",
      config: { ...DEFAULT_CFG, perNodeCap: 1 },
      initialCheckpoints: [],
      steps: [
        { nowMs: BASE_TIME_MS, input: { type: "connect", connectionId: "c1" } },
        {
          nowMs: BASE_TIME_MS + 10,
          input: { type: "client-message", connectionId: "c1", message: { type: "hello", token: `valid:${USER_1}`, start: { mode: "hizli-tur", scope: { mode: "karisik" } } } },
        },
        {
          nowMs: BASE_TIME_MS + 20,
          input: { type: "reserve-response", connectionId: "c1", reserveRequestId: reserveReqId1, ok: true, response: makeReserveResponse(SESSION_1, 1) },
        },
        { nowMs: BASE_TIME_MS + 30, input: { type: "connect", connectionId: "c2" } },
        {
          nowMs: BASE_TIME_MS + 40,
          input: { type: "client-message", connectionId: "c2", message: { type: "hello", token: `valid:${USER_2}`, start: { mode: "hizli-tur", scope: { mode: "karisik" } } } },
        },
        {
          nowMs: BASE_TIME_MS + 500,
          input: { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "hizli-tur:tarih:item-01", choiceIndex: 1, clientSeq: 1 } },
        },
        { nowMs: BASE_TIME_MS + 600, input: { type: "finalize-response", sessionId: SESSION_1, ok: true, status: "COMMITTED" } },
      ],
    },
    {
      name: "drain-rejects-new-hello-preserves-live",
      description: "After drain, new hello receives terminated{draining} while live session completes.",
      config: DEFAULT_CFG,
      initialCheckpoints: [],
      steps: [
        { nowMs: BASE_TIME_MS, input: { type: "connect", connectionId: "c1" } },
        {
          nowMs: BASE_TIME_MS + 10,
          input: { type: "client-message", connectionId: "c1", message: { type: "hello", token: `valid:${USER_1}`, start: { mode: "hizli-tur", scope: { mode: "karisik" } } } },
        },
        {
          nowMs: BASE_TIME_MS + 20,
          input: { type: "reserve-response", connectionId: "c1", reserveRequestId: reserveReqId1, ok: true, response: makeReserveResponse(SESSION_2, 1) },
        },
        { nowMs: BASE_TIME_MS + 30, input: { type: "drain" } },
        { nowMs: BASE_TIME_MS + 40, input: { type: "connect", connectionId: "c2" } },
        {
          nowMs: BASE_TIME_MS + 50,
          input: { type: "client-message", connectionId: "c2", message: { type: "hello", token: `valid:${USER_2}`, start: { mode: "hizli-tur", scope: { mode: "karisik" } } } },
        },
        {
          nowMs: BASE_TIME_MS + 500,
          input: { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "hizli-tur:tarih:item-01", choiceIndex: 1, clientSeq: 1 } },
        },
        { nowMs: BASE_TIME_MS + 600, input: { type: "finalize-response", sessionId: SESSION_2, ok: true, status: "COMMITTED" } },
      ],
    },
    {
      name: "expiry-finalizes-accepted-evidence",
      description: "When now > expiresAt, further answer receives error, one finalize with accepted evidence, and terminated{expired} (D-W12-17).",
      config: DEFAULT_CFG,
      initialCheckpoints: [],
      steps: [
        { nowMs: BASE_TIME_MS, input: { type: "connect", connectionId: "c1" } },
        {
          nowMs: BASE_TIME_MS + 10,
          input: { type: "client-message", connectionId: "c1", message: { type: "hello", token: `valid:${USER_1}`, start: { mode: "hizli-tur", scope: { mode: "karisik" } } } },
        },
        {
          nowMs: BASE_TIME_MS + 20,
          input: {
            type: "reserve-response",
            connectionId: "c1",
            reserveRequestId: reserveReqId1,
            ok: true,
            response: makeReserveResponse(SESSION_3, 3, new Date(BASE_TIME_MS + 10000).toISOString()),
          },
        },
        {
          nowMs: BASE_TIME_MS + 2000,
          input: { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "hizli-tur:tarih:item-01", choiceIndex: 1, clientSeq: 1 } },
        },
        {
          nowMs: BASE_TIME_MS + 12000,
          input: { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "hizli-tur:tarih:item-02", choiceIndex: 1, clientSeq: 2 } },
        },
      ],
    },
    {
      name: "participant-smuggling-terminated",
      description: "Client message carrying smuggled userId/participant field terminates with protocol-error (§SEC28.4).",
      config: DEFAULT_CFG,
      initialCheckpoints: [],
      steps: [
        { nowMs: BASE_TIME_MS, input: { type: "connect", connectionId: "c1" } },
        {
          nowMs: BASE_TIME_MS + 10,
          input: {
            type: "client-message",
            connectionId: "c1",
            message: {
              type: "hello",
              token: `valid:${USER_1}`,
              userId: USER_2,
              start: { mode: "hizli-tur", scope: { mode: "karisik" } },
            },
          },
        },
      ],
    },
  ];
  // Silence unused constant warning if reserveReqId2 is not needed in single-hello scenarios
  void reserveReqId2;
}

export function buildScenarioGolden(): SessionScenarioGolden {
  const defs = buildScenarioDefinitions();
  const scenarios: SessionScenarioEntry[] = defs.map((def) => ({
    name: def.name,
    description: def.description,
    config: def.config,
    initialCheckpoints: def.initialCheckpoints,
    steps: def.steps,
    expect: replayScenario(def),
  }));

  return {
    contract: "realtime-game.session-scenarios",
    contractVersion: 1,
    note: "Language-neutral deterministic session scenarios (W12-S, WAVE12_EXECUTION_BRIEF §4 'W12-S' & 'W12-GB'). Generated by src/test/w12-realtime/scenarios/build-scenarios.ts; parity oracle for Go.",
    scenarios,
  };
}

export function serializeScenarioGolden(): string {
  return `${JSON.stringify(buildScenarioGolden(), null, 2)}\n`;
}

const THIS_FILE = toPosixPath(fileURLToPath(import.meta.url));
const INVOKED_FILE = toPosixPath(path.resolve(process.argv[1] ?? ""));

if (INVOKED_FILE === THIS_FILE) {
  const repoRoot = path.resolve(path.dirname(THIS_FILE), "../../../..");
  const outPath = path.join(repoRoot, "contracts/conformance/realtime-game.session-scenarios.v1.golden.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, serializeScenarioGolden(), "utf8");
  process.stdout.write(`Wrote ${toPosixPath(path.relative(repoRoot, outPath))}\n`);
}
