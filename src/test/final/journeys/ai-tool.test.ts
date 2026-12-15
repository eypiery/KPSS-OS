import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// services/ai-api pins zod v3 while the repo root uses zod v4; import ai-api's ESM zod entry
// so `argsSchema instanceof z.ZodObject` and `_def.unknownKeys === "strict"` match registry.ts.
import { z } from "../../../../services/ai-api/node_modules/zod/index.js";
import {
  SHIPPED_TOOL_DEFINITIONS,
  createToolGateway,
  createToolRegistry,
  type OwnerCommandPort,
} from "../../../../services/ai-api/src/tools/index.js";
import type { ToolDefinitionInput } from "../../../../services/ai-api/src/tools/registry.js";
import {
  LOCAL_SECRETS,
  assertStackReachable,
  createEphemeralStubLearner,
  deleteStubLearner,
  getFinalTopology,
  httpRequest,
  isFinalStackEnabled,
  openTopologyDbClients,
  recordJourneyProbeResult,
  scalarCount,
  type StackTopology,
  type TopologyDbClients,
} from "../support/stack-client";

const AI_TOOL_MUTATION_BLOCKER =
  "SHIPPED_TOOL_DEFINITIONS in ai-api is empty (D-W10-10); no owner mutation tool is registered in any shipped configuration. " +
  "Gateway refuses mutation proposals with TOOLS_DISABLED and scope guard rejects smuggled scope keys with FOREIGN_SCOPE_REJECTED.";

describe("FP-J [AI Tool Mutation] static empty shipped registry & scope-guard pin", () => {
  it("pins that SHIPPED_TOOL_DEFINITIONS is empty and createToolGateway refuses mutations with TOOLS_DISABLED", async () => {
    expect(SHIPPED_TOOL_DEFINITIONS).toEqual([]);

    const gateway = createToolGateway({ toolsEnabled: true });
    const proposeRes = await gateway.propose({
      userId: randomUUID(),
      threadId: randomUUID(),
      assistantTurnId: randomUUID(),
      callIndex: 0,
      toolName: "planner.move_task",
      toolVersion: 1,
      args: { taskId: randomUUID(), targetDate: "2026-08-01" },
    });
    expect(proposeRes).toEqual({ ok: false, code: "TOOLS_DISABLED" });

    const confirmRes = await gateway.confirm({
      userId: randomUUID(),
      operationId: randomUUID(),
    });
    expect(confirmRes).toEqual({ ok: false, code: "TOOLS_DISABLED" });
  });

  it("enforces FOREIGN_SCOPE_REJECTED and CONFIRMATION_PRINCIPAL_MISMATCH on a synthetic tool registry without touching owners", async () => {
    const ownerCalls: unknown[] = [];
    const spyOwner: OwnerCommandPort = {
      supports: (owner) => owner === "planner",
      async execute(target, invocation) {
        ownerCalls.push({ target, invocation });
        return { kind: "committed" };
      },
    };

    const syntheticRegistry = createToolRegistry([
      {
        name: "planner.move_task",
        version: 1,
        argsSchema: z.strictObject({
          taskId: z.string().uuid(),
          targetDate: z.string().min(10),
        }) as unknown as ToolDefinitionInput["argsSchema"],
        uuidArgKeys: ["taskId"],
        target: { owner: "planner", path: "/v1/internal/planner/move-task" },
      },
    ]);

    const liveGateway = createToolGateway(
      { toolsEnabled: true },
      { registry: syntheticRegistry, ownerCommandPort: spyOwner },
    );

    const userId = randomUUID();
    const otherUserId = randomUUID();
    const threadId = randomUUID();
    const turnId = randomUUID();
    const taskId = randomUUID();

    // 1. Smuggled scope key -> FOREIGN_SCOPE_REJECTED, 0 owner calls
    const scopeSmuggle = await liveGateway.propose({
      userId,
      threadId,
      assistantTurnId: turnId,
      callIndex: 0,
      toolName: "planner.move_task",
      toolVersion: 1,
      args: { taskId, targetDate: "2026-08-01", preparation_id: randomUUID() },
    });
    expect(scopeSmuggle).toEqual({ ok: false, code: "FOREIGN_SCOPE_REJECTED" });
    expect(ownerCalls).toHaveLength(0);

    // 2. Undeclared UUID arg -> FOREIGN_SCOPE_REJECTED, 0 owner calls
    const undeclaredUuid = await liveGateway.propose({
      userId,
      threadId,
      assistantTurnId: turnId,
      callIndex: 1,
      toolName: "planner.move_task",
      toolVersion: 1,
      args: { taskId, targetDate: randomUUID() },
    });
    expect(undeclaredUuid).toEqual({ ok: false, code: "FOREIGN_SCOPE_REJECTED" });
    expect(ownerCalls).toHaveLength(0);

    // 3. Unknown tool -> UNKNOWN_TOOL, 0 owner calls
    const unknownTool = await liveGateway.propose({
      userId,
      threadId,
      assistantTurnId: turnId,
      callIndex: 2,
      toolName: "exams.delete_all",
      toolVersion: 1,
      args: {},
    });
    expect(unknownTool).toEqual({ ok: false, code: "UNKNOWN_TOOL" });

    // 4. Valid proposal confirmed by wrong principal -> CONFIRMATION_PRINCIPAL_MISMATCH, 0 owner calls
    const proposed = await liveGateway.propose({
      userId,
      threadId,
      assistantTurnId: turnId,
      callIndex: 3,
      toolName: "planner.move_task",
      toolVersion: 1,
      args: { taskId, targetDate: "2026-08-01" },
    });
    expect(proposed).toMatchObject({ ok: true, status: "pending_confirmation" });
    if (!proposed.ok) throw new Error("expected pending_confirmation");

    const mismatch = await liveGateway.confirm({
      userId: otherUserId,
      operationId: proposed.operationId,
    });
    expect(mismatch).toEqual({ ok: false, code: "CONFIRMATION_PRINCIPAL_MISMATCH" });
    expect(ownerCalls).toHaveLength(0);
  });
});

describe.skipIf(!isFinalStackEnabled())("FP-J [AI Tool Mutation] live stack probe and pin", () => {
  let topology: StackTopology;
  let dbs: TopologyDbClients;

  beforeAll(async () => {
    topology = getFinalTopology();
    await assertStackReachable(topology);
    dbs = openTopologyDbClients(topology);
  }, 60_000);

  afterAll(async () => {
    await dbs?.closeAll();
  });

  it("verifies live ai-api exposes no tool mutation endpoints and leaves owner-DB row counts untouched", async () => {
    const startedAt = Date.now();
    const learner = await createEphemeralStubLearner(topology, "fpj-ai-tool");

    try {
      const countsBefore = {
        plannerTasks: await scalarCount(dbs.planner`SELECT count(*)::int AS n FROM tasks`),
        studySessions: await scalarCount(dbs.progress`SELECT count(*)::int AS n FROM study_sessions`),
        exams: await scalarCount(dbs.exams`SELECT count(*)::int AS n FROM exams`),
      };

      // 1. No public/internal tool mutation HTTP routes exist on ai-api
      for (const route of ["/v1/tools", "/v1/tools/propose", "/v1/tools/confirm", "/v1/internal/ai/tools/execute"]) {
        const res = await httpRequest(`${topology.apiUrls.ai}${route}`, {
          method: "POST",
          bearerToken: learner.accessToken,
          headers: {
            "x-service-caller": "core",
            "x-service-auth": LOCAL_SECRETS.coreToAi,
          },
          body: { toolName: "planner.move_task", args: {} },
        });
        expect(res.status, `${route} must return 404`).toBe(404);
      }

      // 2. Chat endpoint remains advisory-only under FAKE_AI_PROVIDER
      const chatRes = await httpRequest<{
        content?: string;
        toolCalls?: unknown[];
        invocations?: Array<{ provider?: string }>;
      }>(
        `${topology.apiUrls.ai}/v1/chat`,
        {
          method: "POST",
          bearerToken: learner.accessToken,
          body: { message: "Bugün çalışma görevimi yarına taşı.", stream: false },
        },
      );
      expect(chatRes.status, chatRes.text).toBe(200);
      expect(chatRes.json.toolCalls ?? []).toEqual([]);
      for (const inv of chatRes.json.invocations ?? []) {
        expect(inv.provider).toBe("fake_ai");
      }

      // 3. Verify owner-DB row counts did not change
      const countsAfter = {
        plannerTasks: await scalarCount(dbs.planner`SELECT count(*)::int AS n FROM tasks`),
        studySessions: await scalarCount(dbs.progress`SELECT count(*)::int AS n FROM study_sessions`),
        exams: await scalarCount(dbs.exams`SELECT count(*)::int AS n FROM exams`),
      };
      expect(countsAfter).toEqual(countsBefore);

      recordJourneyProbeResult({
        journeyId: "CJ-AI-TOOL-MUTATION",
        canonicalM38Name: "AI-authorized tool mutation",
        status: "FUTURE_CONTEXT_REQUIRED",
        verificationMode: "future_gate",
        outcome: "PINNED_FUTURE",
        durationMs: Date.now() - startedAt,
        recordedAt: new Date().toISOString(),
        blockerReason: AI_TOOL_MUTATION_BLOCKER,
        metrics: {
          shippedToolCount: SHIPPED_TOOL_DEFINITIONS.length,
          chatStatus: chatRes.status,
          ownerDbCountsUnchanged: true,
        },
      });
    } finally {
      await deleteStubLearner(topology, learner.userId);
    }
  });
});
