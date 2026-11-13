import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * W5-D1b (Wave 5 brief §7 W2-5) — EVERY KE mutation Server Action runs its `*Core(...)` with the actor
 * `requireKeRole()` / `requireKeRoleAmong()` resolved bound by `withKeActor` (what the fact recorder reads first,
 * `actorSource = "bound"`). The real action modules and the real `auth.ts` run; every `*.core.ts` export is replaced by a
 * spy that records `currentKeActor()` at call time, and every schema by an identity parser (input validation is out of
 * scope here — `authz-contract.test.ts` covers it). The end-to-end recorder proof is
 * `ke-actor-attribution.recorder.test.ts`.
 */

const USER_ID = "7d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6";
const session = { keRole: "reviewer" as string | null };

vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/lib/supabase/server", () => ({ getAuthenticatedUser: async () => ({ id: USER_ID, email: null }) }));
vi.mock("@/lib/rate-limit", () => ({ assertWriteRateLimit: async () => undefined }));
vi.mock("@/db/rls-client", () => ({
  withRlsDb: async (_userId: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({ select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ role: session.keRole }] }) }) }) }),
}));

const calls: { core: string; bound: unknown }[] = [];

/** Spy module for one `<name>.core.ts` / `<name>.schema.ts`, built from the real file's export names (no import). */
async function fakeModule(file: string) {
  const fsMod = await import("node:fs");
  const pathMod = await import("node:path");
  const { currentKeActor } = await import("@/application/ke-authoring-facts");
  const text = fsMod.readFileSync(pathMod.resolve(__dirname, "..", file), "utf8");
  const out: Record<string, unknown> = {};
  for (const [, name] of text.matchAll(/export (?:async )?function (\w+Core)\b/g)) {
    out[name] = async () => {
      calls.push({ core: name, bound: currentKeActor() });
      return { ok: true };
    };
  }
  for (const [, name] of text.matchAll(/export const (\w+(?:Schema|ActionSchema))\b/g)) {
    out[name] = { parse: (x: unknown) => x, shape: {} };
  }
  return out;
}

vi.mock("../blocks.core", () => fakeModule("blocks.core.ts"));
vi.mock("../concepts.core", () => fakeModule("concepts.core.ts"));
vi.mock("../edges.core", () => fakeModule("edges.core.ts"));
vi.mock("../facts.core", () => fakeModule("facts.core.ts"));
vi.mock("../governance.core", () => fakeModule("governance.core.ts"));
vi.mock("../pages.core", () => fakeModule("pages.core.ts"));
vi.mock("../review.core", () => fakeModule("review.core.ts"));
vi.mock("../validation.core", () => fakeModule("validation.core.ts"));
vi.mock("../blocks.schema", () => fakeModule("blocks.schema.ts"));
vi.mock("../concepts.schema", () => fakeModule("concepts.schema.ts"));
vi.mock("../edges.schema", () => fakeModule("edges.schema.ts"));
vi.mock("../facts.schema", () => fakeModule("facts.schema.ts"));
vi.mock("../governance.schema", () => fakeModule("governance.schema.ts"));
vi.mock("../pages.schema", () => fakeModule("pages.schema.ts"));
vi.mock("../review.schema", () => fakeModule("review.schema.ts"));

const ACTION_FILES = ["blocks", "concepts", "edges", "facts", "governance", "pages", "review", "validation"] as const;
const modules: Record<string, Record<string, unknown>> = {
  blocks: await import("../blocks"),
  concepts: await import("../concepts"),
  edges: await import("../edges"),
  facts: await import("../facts"),
  governance: await import("../governance"),
  pages: await import("../pages"),
  review: await import("../review"),
  validation: await import("../validation"),
};

const READ_ONLY = new Set(["getLearningPath", "getFactFanOut", "getPrerequisitesOf", "determineReleaseType", "assertReviewEntry"]);
const ROLE_LESS_FACT = new Set(["runValidation", "assertReviewExit", "recordAuditLog"]);

/** The role-gated actions, read from the source (any action that calls requireKeRole / requireKeRoleAmong). */
function roleGatedActions(): string[] {
  const names: string[] = [];
  for (const f of ACTION_FILES) {
    const text = fs.readFileSync(path.resolve(__dirname, "..", `${f}.ts`), "utf8");
    for (const chunk of text.split(/^export async function /m).slice(1)) {
      const name = /^(\w+)/.exec(chunk)![1];
      const code = chunk.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, ""); // comments mention requireKeRole()
      if (/requireKeRole(?:Among)?\(/.test(code)) names.push(`${f}.${name}`);
    }
  }
  return names;
}

function action(id: string): (input: unknown) => Promise<unknown> {
  const [file, name] = id.split(".");
  return modules[file][name] as (input: unknown) => Promise<unknown>;
}

describe("every KE mutation action binds its resolved actor around the Core call (W5-D1b)", () => {
  beforeEach(() => {
    calls.length = 0;
    session.keRole = "reviewer"; // satisfies requireKeRoleAmong(["reviewer"]) as well
  });

  const gated = roleGatedActions();

  it("finds all 26 role-gated mutation actions", () => {
    expect(gated).toHaveLength(26);
  });

  for (const id of gated) {
    it(`${id}: the Core runs inside withKeActor with the requireKeRole() actor`, async () => {
      await action(id)({});
      expect(calls).toHaveLength(1);
      expect(calls[0].bound).toEqual({ userId: USER_ID, role: "reviewer", correlationId: undefined });
    });
  }

  for (const name of ROLE_LESS_FACT) {
    const id = [...ACTION_FILES].map((f) => `${f}.${name}`).find((x) => typeof action(x) === "function")!;

    it(`${id}: binds the caller's KE actor when they hold a KE role`, async () => {
      session.keRole = "auditor";
      await action(id)({});
      expect(calls).toHaveLength(1);
      expect(calls[0].bound).toEqual({ userId: USER_ID, role: "auditor", correlationId: undefined });
    });

    it(`${id}: still runs (no new role gate) and binds nothing for a caller without a KE role`, async () => {
      session.keRole = null;
      await expect(action(id)({})).resolves.toEqual({ ok: true });
      expect(calls).toHaveLength(1);
      expect(calls[0].bound).toBeUndefined();
    });
  }

  it("role-gated actions keep failing closed for a caller without a KE role (Core never runs)", async () => {
    session.keRole = null;
    for (const id of gated) {
      await expect(action(id)({}), id).rejects.toThrow();
    }
    expect(calls).toHaveLength(0);
  });

  it("the read-only actions stay unbound", async () => {
    for (const f of ACTION_FILES) {
      for (const name of READ_ONLY) {
        const fn = modules[f][name];
        if (typeof fn === "function") await (fn as (i: unknown) => Promise<unknown>)({});
      }
    }
    expect(calls.map((c) => c.core).sort()).toEqual(
      ["assertReviewEntryCore", "determineReleaseTypeCore", "getFactFanOutCore", "getLearningPathCore", "getPrerequisitesOfCore"],
    );
    expect(calls.every((c) => c.bound === undefined)).toBe(true);
  });
});
