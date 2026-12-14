/**
 * @fileoverview W12-S test 12 — Compile-time type parity between hand-written `T12/model/types.ts`
 * and generated contract types in `@kpss/contracts` (WAVE12_EXECUTION_BRIEF §4 "W12-S" test 12).
 *
 * Handles pre-phase-b (before C(b) regenerates `packages/contracts/src/generated/contracts.ts`) cleanly with zero
 * skips: checks W11-C generated types statically at compile time, verifies C(a)'s canonical TS types pre-phase-b,
 * and once C(b) has regenerated `contracts.ts`, enforces full two-way compile-time assignability via TypeScript's
 * compiler API across all 26 W12 types (plus a drift-bite check proving field drift fails typecheck).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import type * as generated from "@kpss/contracts/generated";
import type * as W12CaProtocol from "../../../../../packages/contracts/src/realtime-game-protocol.js";
import type * as W12CaReserve from "../../../../../packages/contracts/src/game-reserve-realtime-session.js";
import type * as ModelTypes from "../types.js";

// ---------------------------------------------------------------------------------------------------------------------
// Static compile-time checks (active pre-phase-b AND post-phase-b)
// ---------------------------------------------------------------------------------------------------------------------

type MutuallyAssignable<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Expect<T extends true> = T;

export type _GameCoreGameModeParity = Expect<MutuallyAssignable<ModelTypes.GameCoreGameMode, generated.GameCoreGameMode>>;
export type _GameCoreScopeModeParity = Expect<MutuallyAssignable<ModelTypes.GameCoreScopeMode, generated.GameCoreScopeMode>>;
export type _GameCoreFinalizeScopeParity = Expect<MutuallyAssignable<ModelTypes.GameCoreFinalizeScope, generated.GameCoreFinalizeScope>>;
export type _GameCoreFinalizeSourceParity = Expect<MutuallyAssignable<ModelTypes.GameCoreFinalizeSessionSource, generated.GameCoreFinalizeSessionSource>>;
export type _GameCoreEvidenceAnswerParity = Expect<MutuallyAssignable<ModelTypes.GameCoreFinalizeEvidenceAnswer, generated.GameCoreFinalizeEvidenceAnswer>>;
export type _GameCoreEvidenceParity = Expect<MutuallyAssignable<ModelTypes.GameCoreFinalizeEvidence, generated.GameCoreFinalizeEvidence>>;
export type _GameCoreFinalizeReqParity = Expect<MutuallyAssignable<ModelTypes.GameCoreFinalizeSessionRequest, generated.GameCoreFinalizeSessionRequest>>;

// Hand-written types vs W12-C(a) canonical protocol/reserve modules (types without GameScope union narrowing)
export type _CaAnswerShapeParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameAnswerShape, W12CaProtocol.RealtimeGameAnswerShape>>;
export type _CaVerdictParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameAnswerVerdict, W12CaProtocol.RealtimeGameAnswerVerdict>>;
export type _CaFinalizeStateParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameFinalizeState, W12CaProtocol.RealtimeGameFinalizeState>>;
export type _CaTerminationParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameTerminationOutcome, W12CaProtocol.RealtimeGameTerminationOutcome>>;
export type _CaCheckpointStatusParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameCheckpointStatus, W12CaProtocol.RealtimeGameCheckpointStatus>>;
export type _CaResumeMsgParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameResumeMessage, W12CaProtocol.RealtimeGameResumeMessage>>;
export type _CaAnswerMsgParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameAnswerMessage, W12CaProtocol.RealtimeGameAnswerMessage>>;
export type _CaLeaveMsgParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameLeaveMessage, W12CaProtocol.RealtimeGameLeaveMessage>>;
export type _CaPingMsgParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGamePingMessage, W12CaProtocol.RealtimeGamePingMessage>>;
export type _CaWelcomeMsgParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameWelcomeMessage, W12CaProtocol.RealtimeGameWelcomeMessage>>;
export type _CaQuestionItemParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameQuestionItem, W12CaProtocol.RealtimeGameQuestionItem>>;
export type _CaQuestionMsgParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameQuestionMessage, W12CaProtocol.RealtimeGameQuestionMessage>>;
export type _CaAnswerResultMsgParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameAnswerResultMessage, W12CaProtocol.RealtimeGameAnswerResultMessage>>;
export type _CaFinalizeStatusMsgParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameFinalizeStatusMessage, W12CaProtocol.RealtimeGameFinalizeStatusMessage>>;
export type _CaTerminatedMsgParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameTerminatedMessage, W12CaProtocol.RealtimeGameTerminatedMessage>>;
export type _CaErrorMsgParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameErrorMessage, W12CaProtocol.RealtimeGameErrorMessage>>;
export type _CaPongMsgParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGamePongMessage, W12CaProtocol.RealtimeGamePongMessage>>;
export type _CaServerItemParity = Expect<MutuallyAssignable<ModelTypes.RealtimeGameServerItem, W12CaProtocol.RealtimeGameServerItem>>;
export type _CaReserveAnswerKeyParity = Expect<MutuallyAssignable<ModelTypes.GameCoreReserveRealtimeSessionAnswerKey, W12CaReserve.GameCoreReserveRealtimeSessionAnswerKey>>;
export type _CaReserveItemParity = Expect<MutuallyAssignable<ModelTypes.GameCoreReserveRealtimeSessionItem, W12CaReserve.GameCoreReserveRealtimeSessionItem>>;
export type _CaReserveFailureCodeParity = Expect<MutuallyAssignable<ModelTypes.GameCoreReserveRealtimeSessionFailureCode, W12CaReserve.GameCoreReserveRealtimeSessionFailureCode>>;
export type _CaReserveFailureParity = Expect<MutuallyAssignable<ModelTypes.GameCoreReserveRealtimeSessionFailure, W12CaReserve.GameCoreReserveRealtimeSessionFailure>>;

// ---------------------------------------------------------------------------------------------------------------------
// Compiler-API two-way assignability harness (handles pre-phase-b and post-phase-b cleanly)
// ---------------------------------------------------------------------------------------------------------------------

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
const GENERATED_CONTRACTS_PATH = path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts");
const MODEL_TYPES_PATH = path.join(REPO_ROOT, "src/test/w12-realtime/model/types.ts");

const W12_SHARED_TYPE_NAMES = [
  "GameCoreGameMode",
  "GameCoreScopeMode",
  "GameCoreFinalizeScope",
  "GameCoreFinalizeSessionSource",
  "GameCoreFinalizeEvidenceAnswer",
  "GameCoreFinalizeEvidence",
  "GameCoreFinalizeSessionRequest",
] as const;

const W12_NEW_TYPE_NAMES = [
  "RealtimeGameAnswerShape",
  "RealtimeGameAnswerVerdict",
  "RealtimeGameFinalizeState",
  "RealtimeGameTerminationOutcome",
  "RealtimeGameCheckpointStatus",
  "RealtimeGameHelloStart",
  "RealtimeGameHelloMessage",
  "RealtimeGameResumeMessage",
  "RealtimeGameAnswerMessage",
  "RealtimeGameLeaveMessage",
  "RealtimeGamePingMessage",
  "RealtimeGameWelcomeMessage",
  "RealtimeGameQuestionItem",
  "RealtimeGameQuestionMessage",
  "RealtimeGameAnswerResultMessage",
  "RealtimeGameFinalizeStatusMessage",
  "RealtimeGameTerminatedMessage",
  "RealtimeGameErrorMessage",
  "RealtimeGamePongMessage",
  "RealtimeGameServerItem",
  "RealtimeGameCheckpoint",
  "GameCoreReserveRealtimeSessionRequest",
  "GameCoreReserveRealtimeSessionAnswerKey",
  "GameCoreReserveRealtimeSessionItem",
  "GameCoreReserveRealtimeSessionResponse",
  "GameCoreReserveRealtimeSessionFailureCode",
  "GameCoreReserveRealtimeSessionFailure",
] as const;

function compileVirtualCheck(sourceText: string): string[] {
  const virtualFile = path.join(REPO_ROOT, "src/test/w12-realtime/model/__tests__/__virtual_parity__.ts");
  const norm = (p: string) => path.resolve(p).replace(/\\/g, "/").toLowerCase();
  const virtualKey = norm(virtualFile);

  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    skipLibCheck: true,
    skipDefaultLibCheck: true,
    esModuleInterop: true,
  };

  const baseHost = ts.createCompilerHost(options);
  const host: ts.CompilerHost = {
    ...baseHost,
    fileExists: (fileName) => norm(fileName) === virtualKey || baseHost.fileExists(fileName),
    readFile: (fileName) => (norm(fileName) === virtualKey ? sourceText : baseHost.readFile(fileName)),
    getSourceFile: (fileName, languageVersion, onError, shouldCreateNew) => {
      if (norm(fileName) === virtualKey) {
        return ts.createSourceFile(fileName, sourceText, languageVersion, true, ts.ScriptKind.TS);
      }
      return baseHost.getSourceFile(fileName, languageVersion, onError, shouldCreateNew);
    },
  };

  const program = ts.createProgram([virtualFile], options, host);
  const diagnostics = ts.getPreEmitDiagnostics(program, program.getSourceFile(virtualFile));
  return diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
}

function buildParitySnippet(typeNames: readonly string[], modelPath: string, genPath: string): string {
  const relModel = modelPath.replace(/\\/g, "/");
  const relGen = genPath.replace(/\\/g, "/");
  const assertions = typeNames
    .map(
      (name) =>
        `export type _Check_${name} = Expect<Equal2<M.${name}, G.${name}>>;`,
    )
    .join("\n");
  return [
    `import type * as M from ${JSON.stringify(relModel)};`,
    `import type * as G from ${JSON.stringify(relGen)};`,
    `type Equal2<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;`,
    `type Expect<T extends true> = T;`,
    assertions,
    "",
  ].join("\n");
}

describe("W12-S test 12 — generated-type parity check (pre-phase-b & post-phase-b aware)", () => {
  it("verifies two-way compile-time assignability against generated contracts (and bites on field drift)", () => {
    const generatedText = fs.readFileSync(GENERATED_CONTRACTS_PATH, "utf8");
    const hasW12Regenerated =
      generatedText.includes("RealtimeGameHelloMessage") &&
      generatedText.includes("GameCoreReserveRealtimeSessionRequest");

    const typesToVerify: readonly string[] = hasW12Regenerated
      ? [...W12_SHARED_TYPE_NAMES, ...W12_NEW_TYPE_NAMES]
      : [...W12_SHARED_TYPE_NAMES];

    const passDiagnostics = compileVirtualCheck(
      buildParitySnippet(typesToVerify, MODEL_TYPES_PATH, GENERATED_CONTRACTS_PATH),
    );
    expect(passDiagnostics).toEqual([]);

    // Bite test: introducing any field drift must fail compile-time assignability.
    const driftSnippet = [
      `import type * as G from ${JSON.stringify(GENERATED_CONTRACTS_PATH.replace(/\\/g, "/"))};`,
      `type Equal2<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;`,
      `type Expect<T extends true> = T;`,
      `interface DriftedAnswer { itemId: string; selectedIndex: number | null; elapsedMs: number; extraDrift: boolean; }`,
      `export type _ShouldFail = Expect<Equal2<DriftedAnswer, G.GameCoreFinalizeEvidenceAnswer>>;`,
      "",
    ].join("\n");
    const driftDiagnostics = compileVirtualCheck(driftSnippet);
    expect(driftDiagnostics.length).toBeGreaterThan(0);
  });
});
