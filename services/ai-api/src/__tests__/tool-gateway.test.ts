/**
 * W10-T — the AI tool gateway against a deduplicating fake owner over real HTTP (WAVE10 §4 W10-T tests, D-W10-10).
 *
 *  - `UNKNOWN_TOOL`, `UNKNOWN_TOOL_VERSION`, `INVALID_ARGS` (an extra / mistyped argument); flag off → `TOOLS_DISABLED`
 *    with 0 owner calls; the shipped (empty) registry with the flag on → `TOOLS_DISABLED` too.
 *  - `confirm_required`: 0 owner calls before the confirm and exactly 1 after; a confirm by another user →
 *    `CONFIRMATION_PRINCIPAL_MISMATCH` with 0 calls; `suggest_only` never calls the owner.
 *  - Owner 4xx → `OWNER_REJECTED`, no retry; an ambiguous timeout → exactly ONE retry with the same `operationId` and one
 *    committed effect; twice ambiguous → `OWNER_UNAVAILABLE`; a 5xx is ambiguous too.
 *  - The invocation on the wire is a confirmed `ai.toolInvocation` v1 with the server scope, sent as caller `ai-api`
 *    through `owner-http.ts`; no end-user credential is sent.
 *  - The registry fails closed; the provider-neutral `{"tool","args"}` parser accepts only its two forms and never throws,
 *    however deeply the output nests.
 *  - The pending store is fair: one learner's proposals evict only that learner's own oldest proposal.
 */

import { isExecutableAiToolInvocation } from "@kpss/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import type { ToolGatewayPort } from "../orchestration/ports.js";
import { createOwnerHttpClient } from "../sources/owner-http.js";
import {
  createInMemoryPendingProposalStore,
  createOwnerCommandPort,
  createToolGateway,
  createToolRegistry,
  deriveToolOperationId,
  NO_OWNER_COMMAND_PORT,
  parseToolCallOutput,
  parseToolCallValue,
  SHIPPED_TOOL_DEFINITIONS,
  ToolRegistryError,
  type ToolGatewayDependencies,
} from "../tools/index.js";
import { TOOL_OWNER_AMBIGUOUS_RETRIES } from "../tools/gateway.js";
import { TOOL_PENDING_MAX_ENTRIES, TOOL_PENDING_MAX_PER_USER, type PendingToolProposal } from "../tools/pending-store.js";
import { startFakeOwnerCommand, type FakeOwnerCommand } from "./support/fake-owner-command.js";

const USER = "22222222-2222-4222-8222-222222222222";
const OTHER_USER = "33333333-3333-4333-8333-333333333333";
const TASK = "44444444-4444-4444-8444-444444444444";
const THREAD = "55555555-5555-4555-8555-555555555555";
const TURN = "66666666-6666-4666-8666-666666666666";
const MOVE_PATH = "/v1/internal/planner/ai-tools/move-task";

const moveArgs = z.object({ taskId: z.string().uuid(), targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict();
const TEST_TOOLS = [
  { name: "planner.move_task", version: 1, argsSchema: moveArgs, uuidArgKeys: ["taskId"], target: { owner: "planner", path: MOVE_PATH } },
  {
    name: "planner.move_task",
    version: 2,
    argsSchema: moveArgs.extend({ reason: z.enum(["tired", "busy"]) }).strict(),
    uuidArgKeys: ["taskId"],
    target: { owner: "planner", path: MOVE_PATH },
  },
  {
    name: "planner.suggest_rest_day",
    version: 1,
    argsSchema: z.object({ date: z.string() }).strict(),
    target: { owner: "planner", path: "/v1/internal/planner/ai-tools/rest-day" },
    confirmation: "suggest_only" as const,
  },
];

let owner: FakeOwnerCommand;
let gateway: ToolGatewayPort;
let clock: number;

function buildGateway(overrides: Partial<ToolGatewayDependencies> = {}): ToolGatewayPort {
  const client = createOwnerHttpClient({ baseUrl: owner.baseUrl, credential: "planner-pair-secret", timeoutMs: 250 });
  return createToolGateway(
    { toolsEnabled: true },
    {
      registry: createToolRegistry(TEST_TOOLS),
      ownerCommandPort: createOwnerCommandPort({ planner: client }),
      pendingStore: createInMemoryPendingProposalStore(),
      now: () => new Date(clock),
      ...overrides,
    },
  );
}

const propose = (g: ToolGatewayPort, over: Record<string, unknown> = {}) =>
  g.propose({
    userId: USER,
    threadId: THREAD,
    assistantTurnId: TURN,
    callIndex: 0,
    toolName: "planner.move_task",
    toolVersion: 1,
    args: { taskId: TASK, targetDate: "2026-03-11" },
    ...over,
  } as Parameters<ToolGatewayPort["propose"]>[0]);

beforeAll(async () => {
  owner = await startFakeOwnerCommand();
});
afterAll(async () => {
  await owner.close();
});
beforeEach(() => {
  owner.reset();
  clock = Date.parse("2026-03-10T09:15:00.000Z");
  gateway = buildGateway();
});

describe("W10-T gateway — flag and registry gates", () => {
  it("flag off → TOOLS_DISABLED for propose and confirm, 0 owner calls, even with a populated registry", async () => {
    const client = createOwnerHttpClient({ baseUrl: owner.baseUrl, credential: "planner-pair-secret", timeoutMs: 250 });
    const off = createToolGateway(
      { toolsEnabled: false },
      { registry: createToolRegistry(TEST_TOOLS), ownerCommandPort: createOwnerCommandPort({ planner: client }) },
    );
    await expect(propose(off)).resolves.toEqual({ ok: false, code: "TOOLS_DISABLED" });
    await expect(off.confirm({ userId: USER, operationId: deriveToolOperationId({ threadId: THREAD, assistantTurnId: TURN, callIndex: 0 }) })).resolves.toEqual({
      ok: false,
      code: "TOOLS_DISABLED",
    });
    expect(owner.requests).toHaveLength(0);
  });

  it("the shipped registry is empty, so a shipped configuration with the flag on still answers TOOLS_DISABLED", async () => {
    expect(SHIPPED_TOOL_DEFINITIONS).toEqual([]);
    const shipped = createToolGateway({ toolsEnabled: true });
    await expect(propose(shipped)).resolves.toEqual({ ok: false, code: "TOOLS_DISABLED" });
    expect(owner.requests).toHaveLength(0);
  });

  it("UNKNOWN_TOOL, UNKNOWN_TOOL_VERSION and INVALID_ARGS (extra / mistyped / missing argument) with 0 owner calls", async () => {
    await expect(propose(gateway, { toolName: "planner.delete_everything" })).resolves.toEqual({ ok: false, code: "UNKNOWN_TOOL" });
    await expect(propose(gateway, { toolName: "Not A Tool" })).resolves.toEqual({ ok: false, code: "UNKNOWN_TOOL" });
    await expect(propose(gateway, { toolVersion: 3 })).resolves.toEqual({ ok: false, code: "UNKNOWN_TOOL_VERSION" });
    await expect(propose(gateway, { toolVersion: 0 })).resolves.toEqual({ ok: false, code: "UNKNOWN_TOOL_VERSION" });
    await expect(propose(gateway, { args: { taskId: TASK, targetDate: "2026-03-11", note: "extra" } })).resolves.toEqual({
      ok: false,
      code: "INVALID_ARGS",
    });
    await expect(propose(gateway, { args: { taskId: TASK, targetDate: 20260311 } })).resolves.toEqual({ ok: false, code: "INVALID_ARGS" });
    await expect(propose(gateway, { args: { taskId: TASK } })).resolves.toEqual({ ok: false, code: "INVALID_ARGS" });
    await expect(propose(gateway, { callIndex: -1 })).resolves.toEqual({ ok: false, code: "INVALID_ARGS" });
    expect(owner.requests).toHaveLength(0);
  });

  it("an omitted version resolves to the highest registered version (its own schema applies)", async () => {
    await expect(propose(gateway, { toolVersion: undefined })).resolves.toEqual({ ok: false, code: "INVALID_ARGS" });
    const proposal = await propose(gateway, { toolVersion: undefined, args: { taskId: TASK, targetDate: "2026-03-11", reason: "busy" } });
    expect(proposal).toMatchObject({ ok: true, status: "pending_confirmation" });
    const confirmed = await gateway.confirm({ userId: USER, operationId: (proposal as { operationId: string }).operationId });
    expect(confirmed).toMatchObject({ ok: true, status: "committed" });
    expect(owner.requests[0]!.body!.toolVersion).toBe(2);
  });
});

describe("W10-T gateway — confirm before commit", () => {
  it("confirm_required: 0 owner calls before the confirm, exactly 1 after, with a confirmed ai.toolInvocation v1", async () => {
    const proposal = await propose(gateway);
    const operationId = deriveToolOperationId({ threadId: THREAD, assistantTurnId: TURN, callIndex: 0 });
    expect(proposal).toEqual({ ok: true, operationId, status: "pending_confirmation" });
    expect(owner.requests).toHaveLength(0);

    await expect(gateway.confirm({ userId: USER, operationId })).resolves.toEqual({ ok: true, operationId, status: "committed" });
    expect(owner.requests).toHaveLength(1);
    const sent = owner.requests[0]!;
    expect(sent.method).toBe("POST");
    expect(sent.path).toBe(MOVE_PATH);
    expect(sent.caller).toBe("ai-api");
    expect(sent.hasServiceAuth).toBe(true);
    expect(sent.hasAuthorization).toBe(false);
    expect(isExecutableAiToolInvocation(sent.body)).toBe(true);
    expect(sent.body).toEqual({
      toolName: "planner.move_task",
      toolVersion: 1,
      operationId,
      scope: { userId: USER, preparationId: null },
      args: { taskId: TASK, targetDate: "2026-03-11" },
      confirmation: { mode: "confirm_required", confirmedAt: "2026-03-10T09:15:00.000Z" },
    });
    expect(owner.committed()).toEqual([operationId]);
  });

  it("a confirm by another user → CONFIRMATION_PRINCIPAL_MISMATCH with 0 calls; the proposer can still confirm", async () => {
    const { operationId } = (await propose(gateway)) as { operationId: string };
    await expect(gateway.confirm({ userId: OTHER_USER, operationId })).resolves.toEqual({ ok: false, code: "CONFIRMATION_PRINCIPAL_MISMATCH" });
    expect(owner.requests).toHaveLength(0);
    await expect(gateway.confirm({ userId: USER, operationId })).resolves.toMatchObject({ ok: true, status: "committed" });
    expect(owner.requests).toHaveLength(1);
  });

  it("suggest_only never calls the owner: the proposal is `suggested` and cannot be confirmed", async () => {
    const proposal = await propose(gateway, { toolName: "planner.suggest_rest_day", toolVersion: 1, args: { date: "2026-03-12" } });
    expect(proposal).toMatchObject({ ok: true, status: "suggested" });
    await expect(gateway.confirm({ userId: USER, operationId: (proposal as { operationId: string }).operationId })).resolves.toEqual({
      ok: false,
      code: "PROPOSAL_NOT_FOUND",
    });
    expect(owner.requests).toHaveLength(0);
  });

  it("a confirmed proposal is consumed: a second (or concurrent) confirm reaches the owner never again", async () => {
    const { operationId } = (await propose(gateway)) as { operationId: string };
    const [a, b] = await Promise.all([gateway.confirm({ userId: USER, operationId }), gateway.confirm({ userId: USER, operationId })]);
    expect([a, b].filter((r) => r.ok)).toHaveLength(1);
    expect([a, b].filter((r) => !r.ok)).toEqual([{ ok: false, code: "PROPOSAL_NOT_FOUND" }]);
    expect(owner.requests).toHaveLength(1);
  });

  it("an unknown operation and an expired proposal are PROPOSAL_NOT_FOUND", async () => {
    await expect(gateway.confirm({ userId: USER, operationId: TASK })).resolves.toEqual({ ok: false, code: "PROPOSAL_NOT_FOUND" });
    const { operationId } = (await propose(gateway)) as { operationId: string };
    clock += 10 * 60 * 1000;
    await expect(gateway.confirm({ userId: USER, operationId })).resolves.toEqual({ ok: false, code: "PROPOSAL_NOT_FOUND" });
    expect(owner.requests).toHaveLength(0);
  });

  it("re-proposing the same call is idempotent; the same coordinates with different arguments are refused", async () => {
    const first = await propose(gateway);
    await expect(propose(gateway)).resolves.toEqual(first);
    await expect(propose(gateway, { args: { taskId: TASK, targetDate: "2026-03-20" } })).resolves.toEqual({ ok: false, code: "INVALID_ARGS" });
  });
});

describe("W10-T pending store — one learner can never evict another learner's proposal", () => {
  const entry = (userId: string, operationId: string, createdAtMs = 0) =>
    ({ userId, tool: TEST_TOOLS[0], invocation: { operationId }, createdAtMs }) as unknown as PendingToolProposal;

  it("ships a per-learner cap well under the process cap", () => {
    expect(TOOL_PENDING_MAX_PER_USER).toBe(16);
    expect(TOOL_PENDING_MAX_ENTRIES).toBe(1_000);
    expect(TOOL_PENDING_MAX_PER_USER).toBeLessThan(TOOL_PENDING_MAX_ENTRIES);
  });

  it("a learner over its cap evicts only its own oldest proposal", () => {
    const store = createInMemoryPendingProposalStore({ maxEntries: 3, maxEntriesPerUser: 2 });
    expect(store.put(entry(USER, "victim"), 0)).toBe("stored");
    for (let i = 0; i < 5; i += 1) expect(store.put(entry(OTHER_USER, `attacker-${i}`), 0)).toBe("stored");
    expect(store.peek("victim", 0)?.userId).toBe(USER);
    expect(store.peek("attacker-0", 0)).toBeUndefined();
    expect(store.peek("attacker-3", 0)).toBeDefined();
    expect(store.peek("attacker-4", 0)).toBeDefined();
    expect(store.size(0)).toBe(3);
  });

  it("when the process cap is full, the learner holding the most proposals loses its oldest one", () => {
    const store = createInMemoryPendingProposalStore({ maxEntries: 4, maxEntriesPerUser: 3 });
    store.put(entry(USER, "victim"), 0);
    store.put(entry(OTHER_USER, "heavy-0"), 0);
    store.put(entry(OTHER_USER, "heavy-1"), 0);
    store.put(entry(OTHER_USER, "heavy-2"), 0);
    expect(store.put(entry(TASK, "third"), 0)).toBe("stored");
    expect(store.peek("victim", 0)).toBeDefined();
    expect(store.peek("heavy-0", 0)).toBeUndefined();
    expect(store.size(0)).toBe(4);
  });

  it("taken and expired entries free their learner's quota", () => {
    const store = createInMemoryPendingProposalStore({ maxEntries: 10, maxEntriesPerUser: 1, ttlMs: 100 });
    store.put(entry(USER, "a"), 0);
    expect(store.take("a", 0)).toBeDefined();
    store.put(entry(USER, "b"), 0);
    store.put(entry(OTHER_USER, "c", 200), 200);
    store.put(entry(USER, "d", 200), 200);
    expect(store.peek("d", 200)).toBeDefined();
    expect(store.size(200)).toBe(2);
  });

  it("refuses non-positive capacities", () => {
    expect(() => createInMemoryPendingProposalStore({ maxEntries: 0 })).toThrow(RangeError);
    expect(() => createInMemoryPendingProposalStore({ maxEntriesPerUser: 0 })).toThrow(RangeError);
  });

  it("through the gateway: another learner's burst of proposals leaves the victim's proposal confirmable", async () => {
    const g = buildGateway({ pendingStore: createInMemoryPendingProposalStore({ maxEntries: 4, maxEntriesPerUser: 2 }) });
    const victim = (await propose(g)) as { operationId: string };
    const burst: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const r = (await propose(g, { userId: OTHER_USER, callIndex: i + 1 })) as { ok: boolean; operationId: string };
      expect(r.ok).toBe(true);
      burst.push(r.operationId);
    }
    await expect(g.confirm({ userId: OTHER_USER, operationId: burst[0]! })).resolves.toEqual({ ok: false, code: "PROPOSAL_NOT_FOUND" });
    await expect(g.confirm({ userId: USER, operationId: victim.operationId })).resolves.toEqual({
      ok: true,
      operationId: victim.operationId,
      status: "committed",
    });
    expect(owner.committed()).toEqual([victim.operationId]);
  });
});

describe("W10-T gateway — owner outcomes and the single retry", () => {
  it("owner 4xx → OWNER_REJECTED with exactly one call (never retried)", async () => {
    owner.script({ status: 409 });
    const { operationId } = (await propose(gateway)) as { operationId: string };
    await expect(gateway.confirm({ userId: USER, operationId })).resolves.toEqual({ ok: false, code: "OWNER_REJECTED" });
    expect(owner.requests).toHaveLength(1);
    expect(owner.committed()).toEqual([]);
  });

  it("an ambiguous timeout → exactly ONE retry with the same operationId; the deduplicating owner commits once", async () => {
    expect(TOOL_OWNER_AMBIGUOUS_RETRIES).toBe(1);
    owner.script("commit-then-hang", "ok");
    const { operationId } = (await propose(gateway)) as { operationId: string };
    await expect(gateway.confirm({ userId: USER, operationId })).resolves.toEqual({ ok: true, operationId, status: "committed" });
    expect(owner.requests).toHaveLength(2);
    expect(owner.requests.map((r) => r.body!.operationId)).toEqual([operationId, operationId]);
    expect(owner.requests[0]!.body).toEqual(owner.requests[1]!.body);
    expect(owner.committed()).toEqual([operationId]);
  });

  it("ambiguous twice → OWNER_UNAVAILABLE after exactly two attempts", async () => {
    owner.script("hang", "hang");
    const { operationId } = (await propose(gateway)) as { operationId: string };
    await expect(gateway.confirm({ userId: USER, operationId })).resolves.toEqual({ ok: false, code: "OWNER_UNAVAILABLE" });
    expect(owner.attempts(operationId)).toBe(2);
    expect(owner.committed()).toEqual([]);
  });

  it("a 5xx is ambiguous: retried once with the same operationId", async () => {
    owner.script({ status: 503 }, "ok");
    const { operationId } = (await propose(gateway)) as { operationId: string };
    await expect(gateway.confirm({ userId: USER, operationId })).resolves.toMatchObject({ ok: true, status: "committed" });
    expect(owner.attempts(operationId)).toBe(2);
    expect(owner.committed()).toEqual([operationId]);
  });
});

describe("W10-T registry — fails closed", () => {
  it("refuses a scope-named argument, a scope-named UUID key, a non-strict schema, a bad name / version / route and a duplicate", () => {
    const base = TEST_TOOLS[0]!;
    const bad = [
      { ...base, argsSchema: z.object({ userId: z.string() }).strict(), uuidArgKeys: [] },
      { ...base, argsSchema: z.object({ preparation_id: z.string() }).strict(), uuidArgKeys: [] },
      { ...base, uuidArgKeys: ["user_id"] },
      { ...base, uuidArgKeys: ["notAnArg"] },
      { ...base, argsSchema: z.object({ taskId: z.string() }), uuidArgKeys: [] },
      { ...base, name: "Bad Name" },
      { ...base, version: 0 },
      { ...base, target: { owner: "planner", path: "/v1/planner/tasks" } },
      { ...base, target: { owner: "Planner!", path: MOVE_PATH } },
    ];
    for (const def of bad) expect(() => createToolRegistry([def]), JSON.stringify({ n: def.name, v: def.version })).toThrow(ToolRegistryError);
    expect(() => createToolRegistry([base, base])).toThrow(ToolRegistryError);
  });

  it("refuses to start a gateway whose tool targets an owner the port cannot reach", () => {
    expect(() => createToolGateway({ toolsEnabled: true }, { registry: createToolRegistry(TEST_TOOLS), ownerCommandPort: NO_OWNER_COMMAND_PORT })).toThrow(
      ToolRegistryError,
    );
  });
});

describe("W10-T provider-neutral tool-call parser", () => {
  it("accepts exactly one JSON object, bare or alone in one fenced block, with an optional version", () => {
    expect(parseToolCallOutput('{"tool":"planner.move_task","args":{"taskId":"x"}}')).toEqual({
      ok: true,
      call: { toolName: "planner.move_task", args: { taskId: "x" } },
    });
    expect(parseToolCallOutput('```json\n{"tool":"planner.move_task","version":2,"args":{}}\n```')).toEqual({
      ok: true,
      call: { toolName: "planner.move_task", toolVersion: 2, args: {} },
    });
  });

  it("ordinary text is NOT_A_TOOL_CALL; a call embedded in prose is never extracted", () => {
    expect(parseToolCallOutput("Bugün paragraf çalışalım.")).toEqual({ ok: false, code: "NOT_A_TOOL_CALL" });
    expect(parseToolCallOutput('Tamam: {"tool":"planner.move_task","args":{}}')).toEqual({ ok: false, code: "NOT_A_TOOL_CALL" });
    expect(parseToolCallOutput('{"answer":"B"}')).toEqual({ ok: false, code: "NOT_A_TOOL_CALL" });
  });

  it("a tool-call-shaped output that breaks the format is MALFORMED_TOOL_CALL", () => {
    const malformed = [
      '{"tool":"planner.move_task","args":{},"userId":"x"}',
      '{"tool":"planner.move_task","args":[]}',
      '{"tool":"planner.move_task"}',
      '{"tool":"Planner Move","args":{}}',
      '{"tool":"planner.move_task","version":0,"args":{}}',
      '{"tool":"planner.move_task","args":{',
      `{"tool":"planner.move_task","args":{"a":${"[".repeat(8)}1${"]".repeat(8)}}}`,
      `{"tool":"planner.move_task","args":{"x":"${"a".repeat(17_000)}"}}`,
    ];
    for (const out of malformed) expect(parseToolCallOutput(out), out.slice(0, 60)).toEqual({ ok: false, code: "MALFORMED_TOOL_CALL" });
  });

  it("deep nesting under the size cap is MALFORMED_TOOL_CALL, never a thrown RangeError", () => {
    for (const levels of [9, 2_000, 4_000, 8_000]) {
      const out = `{"tool":"planner.move_task","args":{"a":${"[".repeat(levels)}${"]".repeat(levels)}}}`;
      expect(out.length).toBeLessThanOrEqual(16_384);
      let result: unknown;
      expect(() => {
        result = parseToolCallOutput(out);
      }, `${levels} levels`).not.toThrow();
      expect(result, `${levels} levels`).toEqual({ ok: false, code: "MALFORMED_TOOL_CALL" });
    }
  });

  it("the decoded-value parser bounds its own walk (no reliance on the size cap or a catch)", () => {
    let deep: unknown = [];
    for (let i = 0; i < 200_000; i += 1) deep = [deep];
    expect(parseToolCallValue({ tool: "planner.move_task", args: { a: deep } })).toEqual({ ok: false, code: "MALFORMED_TOOL_CALL" });
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(parseToolCallValue({ tool: "planner.move_task", args: cyclic })).toEqual({ ok: false, code: "MALFORMED_TOOL_CALL" });
  });

  it("args nested exactly to the depth bound are still accepted", () => {
    const out = `{"tool":"planner.move_task","args":{"a":${"[".repeat(7)}1${"]".repeat(7)}}}`;
    expect(parseToolCallOutput(out)).toMatchObject({ ok: true });
  });
});
