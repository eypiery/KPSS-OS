/**
 * @fileoverview W12-H — Drives W12-S pure reference-model sessions against a live `game-api` stack
 * via `reserve-client-ref` and `finalize-client-ref` (WAVE12_EXECUTION_BRIEF §4 "W12-H" tests 6, 7).
 */

import { randomUUID } from "node:crypto";
import { toGameCoreFinalizeScope } from "@kpss/contracts";
import type { ServerGameItem } from "../../../../services/game-api/src/domain/types.js";
import { SAMPLE_GAME_QUESTIONS } from "../../../../services/game-api/src/domain/mock-data.js";
import {
  createModelState,
  step,
  type GameCoreFinalizeSessionRequest,
  type GameCoreReserveRealtimeSessionItem,
  type ModelEffect,
  type ModelOutput,
  type NodeModelState,
} from "../model/index.js";
import type { SessionScenarioEntry } from "../scenarios/build-scenarios.js";
import type { LaunchedStack } from "./launch-stack.js";
import { createReserveClient, type ReserveClientResult } from "./reserve-client-ref.js";
import { createFinalizeClient, type FinalizeClientResult } from "./finalize-client-ref.js";

export interface GoldenScenarioPlaybackResult {
  readonly scenarioName: string;
  readonly reservedSessionId: string;
  readonly reserveResult: ReserveClientResult;
  readonly finalizeResults: readonly FinalizeClientResult[];
  readonly outputs: readonly ModelOutput[];
  readonly effects: readonly ModelEffect[];
  readonly modelAdvisoryScore: number | null;
  readonly finalState: NodeModelState;
}

/**
 * Converts scenario reserve/checkpoint items into `ServerGameItem[]` padded to 10 items (the Game Core
 * `DEFAULT_RESERVE_ITEM_COUNT`) so `reserveRealtimeSession` returns a valid 10-item session whose leading
 * items match the scenario's exact `itemId`s and `correctIndex`es.
 */
export function buildScenarioServerItems(scenario: SessionScenarioEntry): ServerGameItem[] {
  const fromCheckpoint = scenario.initialCheckpoints[0]?.items;
  const fromReserveStep = scenario.steps.find((s) => s.input.type === "reserve-response");
  const reserveItems: readonly GameCoreReserveRealtimeSessionItem[] | undefined =
    fromReserveStep && fromReserveStep.input.type === "reserve-response" && fromReserveStep.input.ok
      ? fromReserveStep.input.response.items
      : undefined;

  const base: ServerGameItem[] = fromCheckpoint
    ? fromCheckpoint.map((item) => ({
        id: item.itemId,
        questionId: item.questionId,
        subjectSlug: item.subjectSlug,
        subjectLabel: item.subjectLabel,
        topicSlug: item.topicSlug,
        topicTitle: item.topicTitle,
        sectionTitle: item.sectionTitle,
        prompt: item.prompt,
        options: [...item.options],
        correctIndex: item.correctIndex,
        shape: item.shape,
        explanation: { kind: "kural", text: "scenario-item" },
        timeLimitMs: item.timeLimitMs,
        href: item.href,
      }))
    : (reserveItems ?? []).map((item) => ({
        id: item.itemId,
        questionId: item.questionId,
        subjectSlug: item.subjectSlug,
        subjectLabel: item.subjectLabel,
        topicSlug: item.topicSlug,
        topicTitle: item.topicTitle,
        sectionTitle: item.sectionTitle,
        prompt: item.prompt,
        options: [...item.options],
        correctIndex: item.serverAnswerKey.correctIndex,
        shape: item.shape,
        explanation: { kind: "kural", text: "scenario-item" },
        timeLimitMs: item.timeLimitMs,
        href: item.href,
      }));

  const padded = [...base];
  let fillerIdx = 0;
  while (padded.length < 10) {
    const tmpl = SAMPLE_GAME_QUESTIONS[fillerIdx % SAMPLE_GAME_QUESTIONS.length]!;
    padded.push({
      ...tmpl,
      id: `scenario-pad-${scenario.name}#${fillerIdx + 1}`,
      questionId: `q-pad-${fillerIdx + 1}`,
    });
    fillerIdx += 1;
  }
  return padded;
}

/**
 * Plays a golden scenario (that starts via `hello` -> `reserve` and reaches `finalize`) against a live stack,
 * returning the real reserve projection, real finalize results, and the model's advisory score.
 */
export async function playGoldenScenarioAgainstStack(
  scenario: SessionScenarioEntry,
  stack: LaunchedStack
): Promise<GoldenScenarioPlaybackResult> {
  const userSub = randomUUID();
  const token = await stack.mint(userSub);

  const reserveClient = createReserveClient({
    gameApiUrl: stack.gameApiUrl,
    callerId: stack.serviceAuth.callerId,
    credential: stack.serviceAuth.credential,
  });
  const finalizeClient = createFinalizeClient({
    gameApiUrl: stack.gameApiUrl,
    callerId: stack.serviceAuth.callerId,
    credential: stack.serviceAuth.credential,
  });

  // Always reserve a real `realtime` session on game-api with `{ mode: "karisik" }` so the QuestionProvider
  // serves the scenario's leading items cleanly.
  const reserveReqId = randomUUID();
  const reserveRes = await reserveClient.reserve(token, {
    reserveRequestId: reserveReqId,
    mode: "hizli-tur",
    scope: { mode: "karisik" },
  });
  if (!reserveRes.ok) {
    throw new Error(`Scenario '${scenario.name}' reserve failed: ${JSON.stringify(reserveRes)}`);
  }
  const realSessionId = reserveRes.response.sessionId;

  // Replay the scenario's steps through the pure model, mapping the reserve response and finalize effects to the
  // real reserved `sessionId` and items.
  let state = createModelState(scenario.config, scenario.initialCheckpoints);
  const outputs: ModelOutput[] = [];
  const effects: ModelEffect[] = [];
  const finalizeResults: FinalizeClientResult[] = [];
  let syntheticSessionId: string | undefined;

  for (const s of scenario.steps) {
    let mappedInput = s.input;
    if (mappedInput.type === "reserve-response" && mappedInput.ok) {
      syntheticSessionId = mappedInput.response.sessionId;
      mappedInput = {
        ...mappedInput,
        response: {
          ...mappedInput.response,
          sessionId: realSessionId,
          items: reserveRes.response.items.slice(0, mappedInput.response.items.length),
        },
      };
    } else if (mappedInput.type === "finalize-response" && mappedInput.sessionId === syntheticSessionId) {
      mappedInput = {
        ...mappedInput,
        sessionId: realSessionId,
      };
    }

    const res = step(state, mappedInput, s.nowMs);
    state = res.state;
    outputs.push(...res.outputs);
    effects.push(...res.effects);

    for (const eff of res.effects) {
      if (eff.type === "finalize") {
        const finalizeReq: GameCoreFinalizeSessionRequest = {
          ...eff.body,
          sessionId: realSessionId,
        };
        const finRes = await finalizeClient.finalize(finalizeReq);
        finalizeResults.push(finRes);
      }
    }
  }

  const liveSessions = Object.values(state.sessions);
  const lastSession = liveSessions.length > 0 ? liveSessions[liveSessions.length - 1]! : null;

  return {
    scenarioName: scenario.name,
    reservedSessionId: realSessionId,
    reserveResult: reserveRes,
    finalizeResults,
    outputs,
    effects,
    modelAdvisoryScore: lastSession ? lastSession.score : null,
    finalState: state,
  };
}

/**
 * Plays a safe-terminated scenario on a real reserved session: reserves via HTTP, disconnects, expires past
 * grace period in the model, and confirms zero finalize effects or HTTP calls are emitted.
 */
export async function playSafeTerminatedSessionAgainstStack(stack: LaunchedStack): Promise<{
  sessionId: string;
  finalizeCallsCount: number;
  tombstoneWritten: boolean;
}> {
  const userSub = randomUUID();
  const token = await stack.mint(userSub);
  const reserveClient = createReserveClient({
    gameApiUrl: stack.gameApiUrl,
    callerId: stack.serviceAuth.callerId,
    credential: stack.serviceAuth.credential,
  });

  const baseNow = Date.now();
  let state = createModelState({ nodeId: "node-1", gracePeriodMs: 30_000 });
  const r1 = step(state, { type: "connect", connectionId: "c1" }, baseNow);
  state = r1.state;

  const rHello = step(
    state,
    {
      type: "client-message",
      connectionId: "c1",
      message: {
        type: "hello",
        token: `valid:${userSub}`,
        start: { mode: "hizli-tur", scope: { mode: "karisik" } },
      },
    },
    baseNow + 20
  );
  state = rHello.state;

  const reserveEff = rHello.effects.find((e): e is Extract<ModelEffect, { type: "reserve" }> => e.type === "reserve");
  if (!reserveEff) throw new Error("Expected reserve effect after hello");

  const contractScope = toGameCoreFinalizeScope(reserveEff.request.scope);
  if (!contractScope) {
    throw new Error(`Invalid scope in reserve effect: ${JSON.stringify(reserveEff.request.scope)}`);
  }
  const reserved = await reserveClient.reserve(token, {
    reserveRequestId: reserveEff.request.reserveRequestId,
    mode: reserveEff.request.mode,
    scope: contractScope,
  });
  if (!reserved.ok) throw new Error("Reserve failed during safe-terminate playback");

  const rReserved = step(
    state,
    {
      type: "reserve-response",
      connectionId: "c1",
      reserveRequestId: reserveEff.request.reserveRequestId,
      ok: true,
      response: reserved.response,
    },
    baseNow + 50
  );
  state = rReserved.state;

  // Answer 1 question, then disconnect and let rebind grace expire -> safe-terminated + tombstone, NO finalize.
  const firstItemId = reserved.response.items[0]!.itemId;
  const rAns = step(
    state,
    {
      type: "client-message",
      connectionId: "c1",
      message: { type: "answer", itemId: firstItemId, choiceIndex: 0, clientSeq: 1 },
    },
    baseNow + 500
  );
  state = rAns.state;

  const rDisc = step(state, { type: "disconnect", connectionId: "c1" }, baseNow + 600);
  state = rDisc.state;

  const rTick = step(state, { type: "tick" }, baseNow + 40_000);
  state = rTick.state;

  const allEffects = [...rReserved.effects, ...rAns.effects, ...rDisc.effects, ...rTick.effects];
  const finalizeCallsCount = allEffects.filter((e) => e.type === "finalize").length;
  const tombstoneWritten = allEffects.some(
    (e) => e.type === "write-tombstone" && e.sessionId === reserved.response.sessionId
  );

  return {
    sessionId: reserved.response.sessionId,
    finalizeCallsCount,
    tombstoneWritten,
  };
}
