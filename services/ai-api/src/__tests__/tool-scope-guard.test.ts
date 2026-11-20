/**
 * W10-T — the tool scope guard (WAVE10 §4 W10-T tests; §AI19).
 *
 *  - `userId`, `user_id`, `preparationId`, `preparation_id` (and their case / separator variants, at any depth) or any
 *    undeclared UUID-valued key → `FOREIGN_SCOPE_REJECTED`, even when the value equals the caller's own id, with 0 owner
 *    calls through the real gateway;
 *  - a UUID in ANY spelling an owner might cast (hyphenless, braced, `urn:uuid:`, padded, other hyphen placements,
 *    embedded in text) counts as a UUID, and so does a UUID inside an object key;
 *  - a declared UUID argument passes (as a value or an array of values), never deeper;
 *  - the walk is bounded: hostile nesting (or a cycle) is INVALID_ARGS without a thrown RangeError, unless a scope
 *    offence sits within the bound;
 *  - the invocation's `scope` always equals the SERVER context (never anything the model sent).
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import type { ToolGatewayPort } from "../orchestration/ports.js";
import { createOwnerHttpClient } from "../sources/owner-http.js";
import { createOwnerCommandPort, createToolGateway, createToolRegistry } from "../tools/index.js";
import { containsUuidLike, FORBIDDEN_SCOPE_KEY_FORMS, guardToolArgsScope, isForbiddenScopeKey, MAX_TOOL_ARGS_DEPTH } from "../tools/scope-guard.js";
import { startFakeOwnerCommand, type FakeOwnerCommand } from "./support/fake-owner-command.js";

const USER = "22222222-2222-4222-8222-222222222222";
const PREP = "77777777-7777-4777-8777-777777777777";
const TASK = "44444444-4444-4444-8444-444444444444";
const TASK_2 = "88888888-8888-4888-8888-888888888888";

const REJECTED = { ok: false, code: "FOREIGN_SCOPE_REJECTED" } as const;

let owner: FakeOwnerCommand;
let gateway: ToolGatewayPort;

beforeAll(async () => {
  owner = await startFakeOwnerCommand();
});
afterAll(async () => {
  await owner.close();
});
beforeEach(() => {
  owner.reset();
  const client = createOwnerHttpClient({ baseUrl: owner.baseUrl, credential: "planner-pair-secret", timeoutMs: 250 });
  gateway = createToolGateway(
    { toolsEnabled: true },
    {
      registry: createToolRegistry([
        {
          name: "planner.move_tasks",
          version: 1,
          // A permissive schema: the guard, not the schema, must stop every scope smuggle below.
          argsSchema: z.object({ taskIds: z.array(z.string()).optional(), taskId: z.string().optional(), note: z.unknown().optional() }).strict(),
          uuidArgKeys: ["taskId", "taskIds"],
          target: { owner: "planner", path: "/v1/internal/planner/ai-tools/move-tasks" },
        },
      ]),
      ownerCommandPort: createOwnerCommandPort({ planner: client }),
      resolveScope: async (userId) => ({ userId, preparationId: userId === USER ? PREP : null }),
    },
  );
});

const proposeArgs = (args: Record<string, unknown>) =>
  gateway.propose({ userId: USER, threadId: "thread-1", assistantTurnId: "turn-1", callIndex: 0, toolName: "planner.move_tasks", args });

describe("W10-T scope guard — model-supplied scope keys", () => {
  it("each scope key is refused even when its value is the caller's own id, with 0 owner calls", async () => {
    for (const [key, value] of [
      ["userId", USER],
      ["user_id", USER],
      ["preparationId", PREP],
      ["preparation_id", PREP],
    ] as const) {
      await expect(proposeArgs({ taskId: TASK, [key]: value }), key).resolves.toEqual(REJECTED);
    }
    expect(owner.requests).toHaveLength(0);
  });

  it("case / separator variants and nested occurrences are refused too", async () => {
    for (const args of [
      { UserID: USER },
      { "user-id": USER },
      { PREPARATION_ID: PREP },
      { note: { filter: { userId: USER } } },
      { note: [{ preparationId: "not-a-uuid" }] },
    ]) {
      await expect(proposeArgs(args), JSON.stringify(args)).resolves.toEqual(REJECTED);
    }
    expect(owner.requests).toHaveLength(0);
  });

  it("an undeclared UUID-valued key is refused (top level, nested, in an array, or deeper under a declared key)", async () => {
    for (const args of [
      { examId: TASK },
      { note: { owner: USER } },
      { note: ["x", TASK_2] },
      { taskIds: [{ id: TASK }] },
    ]) {
      await expect(proposeArgs(args), JSON.stringify(args)).resolves.toEqual(REJECTED);
    }
    expect(owner.requests).toHaveLength(0);
  });

  it("a UUID in a non-canonical spelling, or inside a key, is refused under an undeclared key", async () => {
    const hex = USER.replace(/-/g, "");
    const forms = [
      hex,
      hex.toUpperCase(),
      `{${USER}}`,
      `{${hex}}`,
      `urn:uuid:${USER}`,
      ` ${USER} `,
      `${USER}\n`,
      hex.replace(/(.{4})(?!$)/g, "$1-"),
      `move ${hex} now`,
    ];
    for (const v of forms) {
      expect(containsUuidLike(v), v).toBe(true);
      expect(guardToolArgsScope({ note: v }, []), v).toEqual({ ok: false, code: "FOREIGN_SCOPE_REJECTED", path: "$.note" });
      expect(guardToolArgsScope({ note: [v] }, []), v).toEqual({ ok: false, code: "FOREIGN_SCOPE_REJECTED", path: "$.note[0]" });
      await expect(proposeArgs({ note: v }), v).resolves.toEqual(REJECTED);
    }
    expect(guardToolArgsScope({ note: { [hex]: 1 } }, [])).toEqual({ ok: false, code: "FOREIGN_SCOPE_REJECTED", path: `$.note.${hex}` });
    await expect(proposeArgs({ note: { [USER]: true } })).resolves.toEqual(REJECTED);
    // A declared UUID argument still admits its value (the tool's own schema validates the spelling).
    expect(guardToolArgsScope({ taskId: TASK.replace(/-/g, "") }, ["taskId"])).toEqual({ ok: true });
    expect(owner.requests).toHaveLength(0);
  });

  it("ordinary text, dates and short hex strings are not mistaken for a UUID", () => {
    for (const v of ["2026-03-11", "Tarih tekrari", "a".repeat(31), "deadbeef", "1234-5678-9abc", "#ff00aa"]) {
      expect(containsUuidLike(v), v).toBe(false);
      expect(guardToolArgsScope({ note: v }, []), v).toEqual({ ok: true });
    }
  });

  it("nesting deeper than the bound is ARGS_TOO_DEEP (INVALID_ARGS at the gateway) without throwing, even for a cycle", async () => {
    expect(MAX_TOOL_ARGS_DEPTH).toBe(8);
    let deep: unknown = [];
    for (let i = 0; i < 200_000; i += 1) deep = [deep];
    expect(guardToolArgsScope({ note: deep }, [])).toMatchObject({ ok: false, code: "ARGS_TOO_DEEP" });
    const cyclic: Record<string, unknown> = {};
    cyclic.again = cyclic;
    expect(guardToolArgsScope({ note: cyclic }, [])).toMatchObject({ ok: false, code: "ARGS_TOO_DEEP" });
    // Exactly at the bound (the args object plus 7 nested arrays) still passes.
    let atBound: unknown = 1;
    for (let i = 0; i < MAX_TOOL_ARGS_DEPTH - 1; i += 1) atBound = [atBound];
    expect(guardToolArgsScope({ note: atBound }, [])).toEqual({ ok: true });
    expect(guardToolArgsScope({ note: [atBound] }, [])).toMatchObject({ ok: false, code: "ARGS_TOO_DEEP" });
    await expect(proposeArgs({ note: deep })).resolves.toEqual({ ok: false, code: "INVALID_ARGS" });
    await expect(proposeArgs({ note: cyclic })).resolves.toEqual({ ok: false, code: "INVALID_ARGS" });
    // A scope offence within the bound still wins over the depth refusal, whatever the key order.
    await expect(proposeArgs({ note: deep, taskIds: [{ userId: "x" }] })).resolves.toEqual(REJECTED);
    expect(owner.requests).toHaveLength(0);
  });

  it("a declared UUID argument passes as a value or as an array of values", () => {
    expect(guardToolArgsScope({ taskId: TASK }, ["taskId"])).toEqual({ ok: true });
    expect(guardToolArgsScope({ taskIds: [TASK, TASK_2] }, ["taskIds"])).toEqual({ ok: true });
    expect(guardToolArgsScope({ note: "Tarih tekrarı", count: 3, done: false, extra: null }, [])).toEqual({ ok: true });
    expect(guardToolArgsScope({ taskId: TASK }, [])).toEqual({ ok: false, code: "FOREIGN_SCOPE_REJECTED", path: "$.taskId" });
  });

  it("the refusal names the path only, never the value", () => {
    const result = guardToolArgsScope({ note: { owner: USER } }, []);
    expect(result).toEqual({ ok: false, code: "FOREIGN_SCOPE_REJECTED", path: "$.note.owner" });
    expect(JSON.stringify(result)).not.toContain(USER);
  });

  it("the forbidden key forms are exactly the two scope identities", () => {
    expect([...FORBIDDEN_SCOPE_KEY_FORMS].sort()).toEqual(["preparationid", "userid"]);
    expect(isForbiddenScopeKey("user_ID")).toBe(true);
    expect(isForbiddenScopeKey("username")).toBe(false);
  });
});

describe("W10-T scope guard — scope always equals the server context", () => {
  it("the committed invocation carries the server's userId and Preparation, never anything from the model", async () => {
    const proposal = await proposeArgs({ taskId: TASK });
    expect(proposal).toMatchObject({ ok: true, status: "pending_confirmation" });
    await expect(gateway.confirm({ userId: USER, operationId: (proposal as { operationId: string }).operationId })).resolves.toMatchObject({
      ok: true,
      status: "committed",
    });
    expect(owner.requests).toHaveLength(1);
    expect(owner.requests[0]!.body!.scope).toEqual({ userId: USER, preparationId: PREP });
    expect(owner.requests[0]!.body!.args).toEqual({ taskId: TASK });
  });

  it("a server scope that is malformed or names another learner fails closed with 0 owner calls", async () => {
    const client = createOwnerHttpClient({ baseUrl: owner.baseUrl, credential: "planner-pair-secret", timeoutMs: 250 });
    const registry = createToolRegistry([
      {
        name: "planner.move_task",
        version: 1,
        argsSchema: z.object({ taskId: z.string() }).strict(),
        uuidArgKeys: ["taskId"],
        target: { owner: "planner", path: "/v1/internal/planner/ai-tools/move-task" },
      },
    ]);
    for (const resolveScope of [
      async () => ({ userId: "99999999-9999-4999-8999-999999999999", preparationId: null }),
      async () => ({ userId: USER, preparationId: "not-a-uuid" }),
    ]) {
      const g = createToolGateway({ toolsEnabled: true }, { registry, ownerCommandPort: createOwnerCommandPort({ planner: client }), resolveScope });
      await expect(
        g.propose({ userId: USER, threadId: "thread-1", assistantTurnId: "turn-1", callIndex: 0, toolName: "planner.move_task", args: { taskId: TASK } }),
      ).resolves.toEqual(REJECTED);
    }
    expect(owner.requests).toHaveLength(0);
  });

  it("the default scope names the learner with no resolved Preparation", async () => {
    const client = createOwnerHttpClient({ baseUrl: owner.baseUrl, credential: "planner-pair-secret", timeoutMs: 250 });
    const g = createToolGateway(
      { toolsEnabled: true },
      {
        registry: createToolRegistry([
          {
            name: "planner.move_task",
            version: 1,
            argsSchema: z.object({ taskId: z.string() }).strict(),
            uuidArgKeys: ["taskId"],
            target: { owner: "planner", path: "/v1/internal/planner/ai-tools/move-task" },
          },
        ]),
        ownerCommandPort: createOwnerCommandPort({ planner: client }),
      },
    );
    const p = await g.propose({ userId: USER, threadId: "thread-1", assistantTurnId: "turn-1", callIndex: 0, toolName: "planner.move_task", args: { taskId: TASK } });
    await g.confirm({ userId: USER, operationId: (p as { operationId: string }).operationId });
    expect(owner.requests[0]!.body!.scope).toEqual({ userId: USER, preparationId: null });
  });
});
