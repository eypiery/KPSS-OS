import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * W5-D1b (Wave 5 brief §7 W2-5) — the actor `requireKeRole()` resolves REACHES THE FACT RECORDER.
 *
 * Runs the REAL Server Action (`createConcept`, `runValidation`), the REAL `auth.ts` (`requireKeRole`,
 * `resolveKeActorIfAssigned`, `withKeActorIfAssigned`) and the REAL `runKeAuthoringOp` / fact finalization of
 * `src/application/ke-authoring-facts.ts`. Only the I/O seams are faked: the Supabase session, the RLS role lookup, the
 * rate limiter, `runKeOp` (no transaction) and the KE SQL executor (an in-memory responder that captures the
 * `ke_authoring_fact` INSERT). The `*Core` functions are stand-ins that call `runKeAuthoringOp` with the SAME
 * role-only / no-actor hint the real services pass (`DrizzleConceptService.create`: `actor: { role: actingAs }`), so
 * without the action's `withKeActor` the recorder could only produce the sentinel actor.
 */

const USER_ID = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";
const SENTINEL = "00000000-0000-0000-0000-000000000000";

const session = { userId: USER_ID as string | null, keRole: "domain_owner" as string | null };

vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: async () => (session.userId ? { id: session.userId, email: null } : null),
}));
vi.mock("@/lib/rate-limit", () => ({ assertWriteRateLimit: async () => undefined }));
vi.mock("@/db/rls-client", () => ({
  withRlsDb: async (_userId: string, fn: (tx: unknown) => Promise<unknown>) => {
    const tx = { select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ role: session.keRole }] }) }) }) };
    return fn(tx);
  },
}));
vi.mock("@/repositories/knowledge-engine/drizzle/ke-op", () => ({
  runKeOp: (fn: () => Promise<unknown>) => fn(),
}));

interface CapturedFact {
  readonly actorUserIdColumn: unknown;
  readonly payload: { op: string; actor: { userId: string; role: string }; generated: Record<string, unknown> };
}
const captured: CapturedFact[] = [];
const dialect = new PgDialect();
const fakeExecutor = {
  async execute(query: SQL): Promise<unknown[]> {
    const { sql: text, params } = dialect.sqlToQuery(query);
    if (text.includes("pg_attribute")) return []; // no timestamptz columns
    if (text.includes("update ke_authoring_stream")) {
      return [{ last_sequence: captured.length + 1, occurred_at: "2026-11-13T00:00:00.000000Z" }];
    }
    if (text.includes("insert into ke_authoring_fact")) {
      const payloadText = params.find((p) => typeof p === "string" && p.startsWith('{"op":')) as string;
      captured.push({ actorUserIdColumn: params[3], payload: JSON.parse(payloadText) });
      return [];
    }
    if (text.includes("from profiles")) return [{ role: session.keRole }];
    return []; // row reads: the touched row reads back as deleted (postStateHash null) — irrelevant to the actor
  },
};
vi.mock("@/repositories/knowledge-engine/drizzle/executor", () => ({
  resolveExecutor: () => fakeExecutor,
  currentAmbientKeTx: () => undefined,
  isAmbientKeSavepointFrame: () => false,
  ambientKeSavepointCount: () => 0,
}));

vi.mock("../concepts.core", async () => {
  const { runKeAuthoringOp } = await import("@/application/ke-authoring-facts");
  return {
    createConceptCore: (input: { canonicalName: string; actingAs: string }) =>
      runKeAuthoringOp(
        { op: "concept.create", input: { canonicalName: input.canonicalName }, actor: { role: input.actingAs as never } },
        async (recorder) => {
          recorder.touch("concept", { id: "c0ffee00-0000-4000-8000-000000000001" });
          return { id: "c0ffee00-0000-4000-8000-000000000001" };
        },
      ),
  };
});
vi.mock("../validation.core", async () => {
  const { z } = await import("zod");
  const { runKeAuthoringOp } = await import("@/application/ke-authoring-facts");
  return {
    runValidationSchema: z.object({ entityRef: z.string(), phase: z.string() }),
    // `ValidationService.runForPhase` has no actor parameter at all: the hint is empty.
    runValidationCore: (input: { entityRef: string; phase: string }) =>
      runKeAuthoringOp({ op: "validation.run", input: { ...input }, actor: {} }, async (recorder) => {
        recorder.touch("validation_result", { id: "0a1b2c3d-0000-4000-8000-000000000002" });
        return { overall: "pass" };
      }),
  };
});
vi.mock("../concepts.schema", () => {
  const identity = { parse: (x: unknown) => x };
  return { createConceptSchema: identity };
});

const { createConcept } = await import("../concepts");
const { runValidation } = await import("../validation");
const { createConceptCore } = await import("../concepts.core");

describe("KE actor attribution reaches the fact recorder (W5-D1b)", () => {
  beforeEach(() => {
    captured.length = 0;
    session.userId = USER_ID;
    session.keRole = "domain_owner";
  });

  it("createConcept: the fact carries the requireKeRole() actor, actorSource 'bound', and the actor_user_id column", async () => {
    await createConcept({ canonicalName: "Kavram" } as never);
    expect(captured).toHaveLength(1);
    const [fact] = captured;
    expect(fact.payload.op).toBe("concept.create");
    expect(fact.payload.actor).toEqual({ userId: USER_ID, role: "domain_owner" });
    expect(fact.payload.generated.actorSource).toBe("bound");
    expect(fact.actorUserIdColumn).toBe(USER_ID);
  });

  it("control: the same Core call WITHOUT the action's withKeActor records the sentinel (what W2-5 forbids in production)", async () => {
    await createConceptCore({ canonicalName: "Kavram", actingAs: "domain_owner" } as never);
    const [fact] = captured;
    expect(fact.payload.actor).toEqual({ userId: SENTINEL, role: "domain_owner" });
    expect(fact.payload.generated.actorSource).toBe("unresolved");
    expect(fact.actorUserIdColumn).toBeNull();
  });

  it("authorization unchanged: a caller without a KE role is still rejected by createConcept and no fact is written", async () => {
    session.keRole = null;
    await expect(createConcept({ canonicalName: "Kavram" } as never)).rejects.toThrow("Knowledge Engine rolü");
    expect(captured).toHaveLength(0);
  });

  it("runValidation (role-less action): a KE-role holder's fact carries the bound actor", async () => {
    session.keRole = "reviewer";
    await runValidation({ entityRef: "block:x", phase: "authoring" } as never);
    const [fact] = captured;
    expect(fact.payload.op).toBe("validation.run");
    expect(fact.payload.actor).toEqual({ userId: USER_ID, role: "reviewer" });
    expect(fact.payload.generated.actorSource).toBe("bound");
  });

  it("runValidation keeps its no-role-gate behaviour: a caller without a KE role still runs (actor stays unresolved)", async () => {
    session.keRole = null;
    await expect(runValidation({ entityRef: "block:x", phase: "authoring" } as never)).resolves.toEqual({ overall: "pass" });
    const [fact] = captured;
    expect(fact.payload.generated.actorSource).toBe("unresolved");
  });

  it("runValidation without a session is still rejected (requireAuthenticatedUser)", async () => {
    session.userId = null;
    await expect(runValidation({ entityRef: "block:x", phase: "authoring" } as never)).rejects.toThrow("Oturum bulunamadı");
    expect(captured).toHaveLength(0);
  });
});
