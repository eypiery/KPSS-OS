/**
 * @fileoverview W12-S tests 1-10 — Pure TypeScript reference model unit tests
 * (WAVE12_EXECUTION_BRIEF §4 "W12-S" tests 1-10).
 *
 * Pure, deterministic, zero I/O, zero timers (time & token verifier injected).
 */

import { describe, expect, it } from "vitest";
import { calculatePoints, summarizeSession } from "../../../../../services/game-api/src/domain/scoring.js";
import type { ServerGameAnswer } from "../../../../../services/game-api/src/domain/types.js";
import {
  buildFinalizeRequest,
  createCheckpoint,
  createModelState,
  hashSessionDomainState,
  restoreSessionFromCheckpoint,
  step,
  type GameCoreReserveRealtimeSessionResponse,
  type ModelEffect,
  type ModelInput,
  type ModelOutput,
  type NodeModelState,
  type TokenVerifier,
} from "../index.js";

const T0 = Date.parse("2026-11-20T12:00:00.000Z");
const EXPIRES_ISO = "2026-11-20T12:30:00.000Z";
const USER_A = "00000000-0000-4000-8000-000000001201";
const USER_B = "00000000-0000-4000-8000-000000001202";
const SESSION_1 = "00000000-0000-4000-8000-0000000c1201";

function reserveResponse(
  sessionId = SESSION_1,
  itemCount = 3,
  expiresAt = EXPIRES_ISO,
  correctIndices?: readonly number[],
): GameCoreReserveRealtimeSessionResponse {
  return {
    sessionId,
    expiresAt,
    mode: "hizli-tur",
    scope: { mode: "ders", subjectSlug: "tarih" },
    scopeLabel: "TARIH Turu",
    items: Array.from({ length: itemCount }, (_, i) => ({
      itemId: `item-${i + 1}`,
      questionId: `q-${i + 1}`,
      subjectSlug: "tarih",
      subjectLabel: "Tarih",
      topicSlug: "tbmm",
      topicTitle: "I. TBMM",
      sectionTitle: "Giriş",
      prompt: `Soru ${i + 1}`,
      options: ["A", "B", "C", "D"],
      shape: "metin",
      timeLimitMs: 15000,
      href: "/notlar/tarih/tbmm",
      serverAnswerKey: { correctIndex: correctIndices?.[i] ?? 1 },
    })),
  };
}

function messagesOf(outputs: readonly ModelOutput[]): Array<Extract<ModelOutput, { kind: "message" }>["message"]> {
  return outputs
    .filter((o): o is Extract<ModelOutput, { kind: "message" }> => o.kind === "message")
    .map((o) => o.message);
}

function startSession(
  initialState: NodeModelState,
  connectionId: string,
  userId: string,
  sessionId: string,
  itemCount: number,
  nowMs: number,
  expiresAt = EXPIRES_ISO,
  correctIndices?: readonly number[],
): { state: NodeModelState; welcome: { sessionId: string; resumeToken: string }; outputs: ModelOutput[]; effects: ModelEffect[] } {
  let state = step(initialState, { type: "connect", connectionId }, nowMs).state;
  const helloRes = step(
    state,
    {
      type: "client-message",
      connectionId,
      message: {
        type: "hello",
        token: `valid:${userId}`,
        start: { mode: "hizli-tur", scope: { mode: "ders", subjectSlug: "tarih" } },
      },
    },
    nowMs + 10,
  );
  state = helloRes.state;
  const reserveEffect = helloRes.effects.find((e): e is Extract<ModelEffect, { type: "reserve" }> => e.type === "reserve")!;
  const resRes = step(
    state,
    {
      type: "reserve-response",
      connectionId,
      reserveRequestId: reserveEffect.request.reserveRequestId,
      ok: true,
      response: reserveResponse(sessionId, itemCount, expiresAt, correctIndices),
    },
    nowMs + 20,
  );
  const welcomeMsg = messagesOf(resRes.outputs).find((m) => m.type === "welcome") as Extract<
    ReturnType<typeof messagesOf>[number],
    { type: "welcome" }
  >;
  return {
    state: resRes.state,
    welcome: { sessionId: welcomeMsg.sessionId, resumeToken: welcomeMsg.resumeToken },
    outputs: resRes.outputs,
    effects: resRes.effects,
  };
}

describe("W12-S — pure TypeScript realtime-game reference model", () => {
  it("Test 1: start rejects bad token (no state, no reserve), reserves once with fresh id, replays reserve-response idempotently, and enforces handshake deadline", () => {
    const rejectVerifier: TokenVerifier = () => ({ ok: false, code: "UNAUTHORIZED", message: "bad jwt" });
    const s0 = createModelState({ handshakeDeadlineMs: 5000 });
    const c1 = step(s0, { type: "connect", connectionId: "c1" }, T0).state;
    const badHello = step(
      c1,
      {
        type: "client-message",
        connectionId: "c1",
        message: { type: "hello", token: "valid:ignored", start: { mode: "hizli-tur", scope: { mode: "karisik" } } },
      },
      T0 + 100,
      { verifyToken: rejectVerifier },
    );
    expect(badHello.effects).toEqual([]);
    expect(Object.keys(badHello.state.sessions)).toHaveLength(0);
    expect(badHello.outputs.some((o) => o.kind === "close")).toBe(true);
    expect(messagesOf(badHello.outputs).some((m) => m.type === "terminated" && m.outcome === "start-rejected")).toBe(true);

    // Valid hello -> exactly one reserve effect with fresh reserveRequestId; replayed response -> welcome once
    const c2 = step(s0, { type: "connect", connectionId: "c2" }, T0).state;
    const okHello = step(
      c2,
      {
        type: "client-message",
        connectionId: "c2",
        message: { type: "hello", token: `valid:${USER_A}`, start: { mode: "hizli-tur", scope: { mode: "karisik" } } },
      },
      T0 + 100,
    );
    const reserveEffects = okHello.effects.filter((e): e is Extract<ModelEffect, { type: "reserve" }> => e.type === "reserve");
    expect(reserveEffects).toHaveLength(1);
    const reqId = reserveEffects[0]!.request.reserveRequestId;
    expect(reqId).toMatch(/^[0-9a-f-]{36}$/i);

    const firstResp = step(
      okHello.state,
      { type: "reserve-response", connectionId: "c2", reserveRequestId: reqId, ok: true, response: reserveResponse(SESSION_1, 2) },
      T0 + 200,
    );
    expect(messagesOf(firstResp.outputs).filter((m) => m.type === "welcome")).toHaveLength(1);

    const replayResp = step(
      firstResp.state,
      { type: "reserve-response", connectionId: "c2", reserveRequestId: reqId, ok: true, response: reserveResponse(SESSION_1, 2) },
      T0 + 250,
    );
    expect(replayResp.outputs).toEqual([]);
    expect(replayResp.effects).toEqual([]);

    // Missing hello/resume before deadline -> terminated{protocol-error}
    const c3 = step(s0, { type: "connect", connectionId: "c3" }, T0).state;
    const beforeDeadline = step(c3, { type: "tick" }, T0 + 4999);
    expect(beforeDeadline.outputs).toEqual([]);
    const pastDeadline = step(beforeDeadline.state, { type: "tick" }, T0 + 5001);
    expect(messagesOf(pastDeadline.outputs)).toEqual([{ type: "terminated", outcome: "protocol-error" }]);
    expect(pastDeadline.outputs.some((o) => o.kind === "close")).toBe(true);
  });

  it("Test 2: resume rejects wrong sub with terminated{identity-mismatch} and no further output, refuses stale resumeToken, and terminates smuggled participant fields", () => {
    const started = startSession(createModelState(), "c1", USER_A, SESSION_1, 3, T0);
    const disconnected = step(started.state, { type: "disconnect", connectionId: "c1" }, T0 + 500).state;

    // Wrong user sub -> terminated{identity-mismatch} and NO further output
    const cWrongUser = step(disconnected, { type: "connect", connectionId: "c-wrong-user" }, T0 + 600).state;
    const mismatch = step(
      cWrongUser,
      {
        type: "client-message",
        connectionId: "c-wrong-user",
        message: { type: "resume", token: `valid:${USER_B}`, sessionId: SESSION_1, resumeToken: started.welcome.resumeToken },
      },
      T0 + 610,
    );
    expect(messagesOf(mismatch.outputs)).toEqual([{ type: "terminated", outcome: "identity-mismatch" }]);
    expect(mismatch.outputs.filter((o) => o.kind === "close")).toHaveLength(1);

    // Stale/foreign resumeToken -> refused
    const cBadToken = step(mismatch.state, { type: "connect", connectionId: "c-bad-tok" }, T0 + 700).state;
    const refused = step(
      cBadToken,
      {
        type: "client-message",
        connectionId: "c-bad-tok",
        message: { type: "resume", token: `valid:${USER_A}`, sessionId: SESSION_1, resumeToken: "rtok_stale_foreign_token_000000" },
      },
      T0 + 710,
    );
    expect(messagesOf(refused.outputs).some((m) => m.type === "error" && m.code === "INVALID_RESUME_TOKEN")).toBe(true);
    expect(messagesOf(refused.outputs).some((m) => m.type === "terminated" && m.outcome === "start-rejected")).toBe(true);

    // Client message naming another participant (§SEC28.4) -> terminate
    const cSmuggle = step(createModelState(), { type: "connect", connectionId: "c-smuggle" }, T0).state;
    const smuggled = step(
      cSmuggle,
      {
        type: "client-message",
        connectionId: "c-smuggle",
        message: { type: "hello", token: `valid:${USER_A}`, participantId: USER_B, start: { mode: "hizli-tur", scope: { mode: "karisik" } } },
      },
      T0 + 50,
    );
    expect(messagesOf(smuggled.outputs)).toEqual([{ type: "terminated", outcome: "protocol-error" }]);
    expect(smuggled.effects).toEqual([]);
  });

  it("Test 3: duplicate answer for one itemId is rejected, evidence preserves acceptance order and enforces max 200 entries", () => {
    const started = startSession(createModelState(), "c1", USER_A, SESSION_1, 3, T0);
    const a1 = step(
      started.state,
      { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "item-1", choiceIndex: 1, clientSeq: 1 } },
      T0 + 1000,
    );
    expect(messagesOf(a1.outputs).some((m) => m.type === "answer-result")).toBe(true);

    const dup = step(
      a1.state,
      { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "item-1", choiceIndex: 2, clientSeq: 2 } },
      T0 + 1200,
    );
    expect(messagesOf(dup.outputs)).toEqual([
      { type: "error", code: "DUPLICATE_ANSWER", message: "Item was already answered in this session." },
    ]);
    expect(dup.state.sessions[SESSION_1]!.evidence.answers).toHaveLength(1);

    const a2 = step(
      dup.state,
      { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "item-2", choiceIndex: null, clientSeq: 3 } },
      T0 + 2500,
    );
    expect(a2.state.sessions[SESSION_1]!.evidence.answers.map((x) => x.itemId)).toEqual(["item-1", "item-2"]);

    // 200-entry bound
    const bigSessionId = "00000000-0000-4000-8000-0000000c2200";
    let bigState = startSession(createModelState(), "c-big", USER_A, bigSessionId, 200, T0).state;
    for (let i = 1; i <= 200; i++) {
      bigState = step(
        bigState,
        { type: "client-message", connectionId: "c-big", message: { type: "answer", itemId: `item-${i}`, choiceIndex: 1, clientSeq: i } },
        T0 + 100 + i * 10,
      ).state;
    }
    expect(bigState.sessions[bigSessionId]!.evidence.answers).toHaveLength(200);
  });

  it("Test 4: advisory answer-result points/combo match game-api calculatePoints & summarizeSession exactly", () => {
    const choices: Array<number | null> = [1, 1, 1, 0, null, 1, 1];
    const correctIndices = [1, 1, 1, 1, 1, 1, 1];
    let state = startSession(createModelState(), "c1", USER_A, SESSION_1, choices.length, T0, EXPIRES_ISO, correctIndices).state;

    const observedResults: Array<{ points: number; comboAfter: number; verdict: string }> = [];
    const expectedServerAnswers: ServerGameAnswer[] = [];
    let expectedCombo = 0;

    for (let i = 0; i < choices.length; i++) {
      const choice = choices[i]!;
      const res = step(
        state,
        { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: `item-${i + 1}`, choiceIndex: choice, clientSeq: i + 1 } },
        T0 + 1000 * (i + 1),
      );
      state = res.state;
      const ansMsg = messagesOf(res.outputs).find((m) => m.type === "answer-result") as Extract<
        ReturnType<typeof messagesOf>[number],
        { type: "answer-result" }
      >;
      const isCorrect = choice !== null && choice === correctIndices[i]!;
      expectedCombo = isCorrect ? expectedCombo + 1 : 0;
      const expectedPoints = calculatePoints(isCorrect, expectedCombo);

      expect(ansMsg.points).toBe(expectedPoints);
      expect(ansMsg.comboAfter).toBe(expectedCombo);
      expect(ansMsg.verdict).toBe(choice === null ? "timeout" : isCorrect ? "right" : "wrong");
      expect(ansMsg.advisory).toBe(true);

      observedResults.push({ points: ansMsg.points, comboAfter: ansMsg.comboAfter, verdict: ansMsg.verdict });
      expectedServerAnswers.push({
        itemId: `item-${i + 1}`,
        selectedIndex: choice,
        isCorrect,
        points: expectedPoints,
        comboAfter: expectedCombo,
        elapsedMs: 1000,
        answeredAt: new Date(T0),
      });
    }

    const summary = summarizeSession(expectedServerAnswers, choices.length);
    expect(state.sessions[SESSION_1]!.score).toBe(summary.basePoints + summary.comboPoints);
    expect(observedResults.reduce((acc, r) => acc + r.points, 0)).toBe(summary.totalScore);
  });

  it("Test 5: checkpoint -> restore on a new node yields identical domain state hash", () => {
    const started = startSession(createModelState({ nodeId: "node-1" }), "c1", USER_A, SESSION_1, 3, T0);
    const afterAns = step(
      started.state,
      { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "item-1", choiceIndex: 1, clientSeq: 1 } },
      T0 + 1500,
    ).state;

    const sessionNode1 = afterAns.sessions[SESSION_1]!;
    const cp = createCheckpoint(sessionNode1, T0 + 1500);
    const hashBefore = hashSessionDomainState(sessionNode1);
    expect(hashSessionDomainState(cp)).toBe(hashBefore);

    // Restore on node-2 via checkpoint + resume
    const node2 = createModelState({ nodeId: "node-2" }, [cp]);
    const c2 = step(node2, { type: "connect", connectionId: "c2" }, T0 + 2000).state;
    const resumed = step(
      c2,
      {
        type: "client-message",
        connectionId: "c2",
        message: { type: "resume", token: `valid:${USER_A}`, sessionId: SESSION_1, resumeToken: started.welcome.resumeToken },
      },
      T0 + 2050,
    );
    const sessionNode2 = resumed.state.sessions[SESSION_1]!;
    expect(hashSessionDomainState(sessionNode2)).toBe(hashBefore);
    expect(restoreSessionFromCheckpoint(cp, { connectionId: "c2", resumeToken: started.welcome.resumeToken, nowMs: T0 + 2050 }).score).toBe(sessionNode1.score);
  });

  it("Test 6: rebind past grace or with no checkpoint emits terminated{safe-terminated}, tombstone effect, and NO finalize effect", () => {
    const node2 = createModelState({ nodeId: "node-2", gracePeriodMs: 30000 });
    const c2 = step(node2, { type: "connect", connectionId: "c2" }, T0 + 50000).state;
    const rebind = step(
      c2,
      {
        type: "client-message",
        connectionId: "c2",
        message: { type: "resume", token: `valid:${USER_A}`, sessionId: SESSION_1, resumeToken: "rtok_missing_checkpoint_0000000" },
      },
      T0 + 50010,
    );
    expect(messagesOf(rebind.outputs)).toEqual([{ type: "terminated", outcome: "safe-terminated" }]);
    expect(rebind.effects.some((e) => e.type === "write-tombstone" && e.sessionId === SESSION_1)).toBe(true);
    expect(rebind.effects.some((e) => e.type === "finalize")).toBe(false);
  });

  it("Test 7: with perNodeCap = N, the (N+1)th hello yields terminated{overloaded} and leaves existing sessions unaffected", () => {
    const cap = 2;
    let state = createModelState({ perNodeCap: cap });
    state = startSession(state, "c1", USER_A, "00000000-0000-4000-8000-0000000c1001", 1, T0).state;
    state = startSession(state, "c2", USER_B, "00000000-0000-4000-8000-0000000c1002", 1, T0 + 50).state;

    state = step(state, { type: "connect", connectionId: "c3" }, T0 + 100).state;
    const overflow = step(
      state,
      {
        type: "client-message",
        connectionId: "c3",
        message: { type: "hello", token: `valid:${USER_A}`, start: { mode: "hizli-tur", scope: { mode: "karisik" } } },
      },
      T0 + 110,
    );
    expect(messagesOf(overflow.outputs)).toEqual([{ type: "terminated", outcome: "overloaded" }]);
    expect(overflow.effects).toEqual([]);

    // Existing sessions finish unaffected
    const finish1 = step(
      overflow.state,
      { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "item-1", choiceIndex: 1, clientSeq: 1 } },
      T0 + 500,
    );
    expect(finish1.effects.some((e) => e.type === "finalize" && e.sessionId === "00000000-0000-4000-8000-0000000c1001")).toBe(true);
  });

  it("Test 8: after drain, new hello gets terminated{draining} while live sessions finish and no checkpoint is dropped", () => {
    const started = startSession(createModelState(), "c1", USER_A, SESSION_1, 1, T0);
    const drained = step(started.state, { type: "drain" }, T0 + 100).state;
    expect(drained.draining).toBe(true);
    expect(drained.checkpoints[SESSION_1]).toBeDefined();

    const c2 = step(drained, { type: "connect", connectionId: "c2" }, T0 + 120).state;
    const rejected = step(
      c2,
      {
        type: "client-message",
        connectionId: "c2",
        message: { type: "hello", token: `valid:${USER_B}`, start: { mode: "hizli-tur", scope: { mode: "karisik" } } },
      },
      T0 + 130,
    );
    expect(messagesOf(rejected.outputs)).toEqual([{ type: "terminated", outcome: "draining" }]);

    // Live session finishes cleanly
    const answered = step(
      rejected.state,
      { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "item-1", choiceIndex: 1, clientSeq: 1 } },
      T0 + 500,
    );
    const finalized = step(answered.state, { type: "finalize-response", sessionId: SESSION_1, ok: true, status: "COMMITTED" }, T0 + 600);
    expect(messagesOf(finalized.outputs).some((m) => m.type === "terminated" && m.outcome === "finished")).toBe(true);
    expect(finalized.state.checkpoints[SESSION_1]?.status).toBe("finished");
  });

  it("Test 9: finish emits exactly one finalize effect with version 1, and replaying the same input log yields a byte-identical finalize body", () => {
    const runLog = (): string => {
      const log: Array<{ nowMs: number; input: ModelInput }> = [
        { nowMs: T0, input: { type: "connect", connectionId: "c1" } },
        {
          nowMs: T0 + 10,
          input: {
            type: "client-message",
            connectionId: "c1",
            message: { type: "hello", token: `valid:${USER_A}`, start: { mode: "hizli-tur", scope: { mode: "karisik" } } },
          },
        },
        {
          nowMs: T0 + 20,
          input: {
            type: "reserve-response",
            connectionId: "c1",
            reserveRequestId: "00000000-0000-4000-9000-000000000001",
            ok: true,
            response: reserveResponse(SESSION_1, 2),
          },
        },
        {
          nowMs: T0 + 1000,
          input: { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "item-1", choiceIndex: 1, clientSeq: 1 } },
        },
        {
          nowMs: T0 + 2500,
          input: { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "item-2", choiceIndex: 0, clientSeq: 2 } },
        },
      ];
      let state = createModelState();
      const finalizeEffects: Array<Extract<ModelEffect, { type: "finalize" }>> = [];
      for (const entry of log) {
        const res = step(state, entry.input, entry.nowMs);
        state = res.state;
        for (const eff of res.effects) {
          if (eff.type === "finalize") finalizeEffects.push(eff);
        }
      }
      expect(finalizeEffects).toHaveLength(1);
      expect(finalizeEffects[0]!.body.finalizationVersion).toBe(1);
      expect(finalizeEffects[0]!.body.source).toBe("realtime-game");
      return JSON.stringify(finalizeEffects[0]!.body);
    };

    const first = runLog();
    const second = runLog();
    expect(first).toBe(second);
    expect(first).toBe(
      JSON.stringify(
        buildFinalizeRequest(
          SESSION_1,
          {
            answers: [
              { itemId: "item-1", selectedIndex: 1, elapsedMs: 980 },
              { itemId: "item-2", selectedIndex: 0, elapsedMs: 1500 },
            ],
          },
          new Date(T0 + 2500).toISOString(),
        ),
      ),
    );
  });

  it("Test 10: when now > expiresAt, further answer receives error, exactly one finalize with accepted evidence, and terminated{expired}", () => {
    const shortExpiryIso = new Date(T0 + 5000).toISOString();
    const started = startSession(createModelState(), "c1", USER_A, SESSION_1, 3, T0, shortExpiryIso);
    const ans1 = step(
      started.state,
      { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "item-1", choiceIndex: 1, clientSeq: 1 } },
      T0 + 1000,
    ).state;

    const expiredAns = step(
      ans1,
      { type: "client-message", connectionId: "c1", message: { type: "answer", itemId: "item-2", choiceIndex: 1, clientSeq: 2 } },
      T0 + 5001,
    );
    const msgs = messagesOf(expiredAns.outputs);
    expect(msgs.some((m) => m.type === "error" && m.code === "SESSION_EXPIRED")).toBe(true);
    expect(msgs.some((m) => m.type === "terminated" && m.outcome === "expired")).toBe(true);
    const finalizeEffects = expiredAns.effects.filter((e): e is Extract<ModelEffect, { type: "finalize" }> => e.type === "finalize");
    expect(finalizeEffects).toHaveLength(1);
    expect(finalizeEffects[0]!.body.evidence.answers.map((a) => a.itemId)).toEqual(["item-1"]);
  });
});
