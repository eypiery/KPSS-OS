/**
 * W10-T — the stable operation identity (WAVE10 §4 W10-T tests, D-W10-8).
 *
 *  - The RFC 9562 Appendix A v5 example vector reproduces (namespace = the DNS namespace
 *    `6ba7b810-9dad-11d1-80b4-00c04fd430c8`, name `www.example.com`, expected `2ed6657d-e927-568b-95e1-2665a8aea6a2`;
 *    copied from RFC 9562 Appendix A.4 at slice start and recorded for the lead's §7).
 *  - The same `(threadId, turnId, callIndex)` gives the same id; any different coordinate gives a different one; the
 *    version nibble is 5 and the variant bits are `10`.
 *  - With the deduplicating fake owner, a duplicate execute after an ambiguous timeout gives exactly ONE committed
 *    command.
 *  - The identity file stays outside the W4-C name-based-UUID fence (it names no Preparation / baseline concept).
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createOwnerHttpClient } from "../sources/owner-http.js";
import { createOwnerCommandPort } from "../tools/owner-command-port.js";
import {
  deriveToolOperationId,
  nameBasedUuidV5,
  OperationIdentityError,
  TOOL_OPERATION_NAMESPACE,
} from "../tools/operation-identity.js";
import { startFakeOwnerCommand, type FakeOwnerCommand } from "./support/fake-owner-command.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const IDENTITY_FILE = path.resolve(HERE, "../tools/operation-identity.ts");

const RFC9562_DNS_NAMESPACE = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
const RFC9562_V5_EXPECTED = "2ed6657d-e927-568b-95e1-2665a8aea6a2";

const coords = { threadId: "55555555-5555-4555-8555-555555555555", assistantTurnId: "66666666-6666-4666-8666-666666666666", callIndex: 0 };

describe("W10-T operation identity — RFC 9562 v5", () => {
  it("reproduces the RFC 9562 Appendix A v5 example vector", () => {
    expect(nameBasedUuidV5(RFC9562_DNS_NAMESPACE, "www.example.com")).toBe(RFC9562_V5_EXPECTED);
    // the namespace's text case does not matter (its bytes do)
    expect(nameBasedUuidV5(RFC9562_DNS_NAMESPACE.toUpperCase(), "www.example.com")).toBe(RFC9562_V5_EXPECTED);
  });

  it("the same coordinates give the same id; a different call index, turn or thread gives a different one", () => {
    const id = deriveToolOperationId(coords);
    expect(deriveToolOperationId({ ...coords })).toBe(id);
    expect(id).toBe(nameBasedUuidV5(TOOL_OPERATION_NAMESPACE, `${coords.threadId}:${coords.assistantTurnId}:0`));
    const others = [
      deriveToolOperationId({ ...coords, callIndex: 1 }),
      deriveToolOperationId({ ...coords, assistantTurnId: "77777777-7777-4777-8777-777777777777" }),
      deriveToolOperationId({ ...coords, threadId: "88888888-8888-4888-8888-888888888888" }),
    ];
    expect(new Set([id, ...others]).size).toBe(4);
  });

  it("carries version nibble 5 and the RFC variant bits in lowercase canonical form", () => {
    for (let callIndex = 0; callIndex < 32; callIndex += 1) {
      const id = deriveToolOperationId({ ...coords, callIndex });
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });

  it("the namespace is a random v4 constant (not a name-based derivation)", () => {
    expect(TOOL_OPERATION_NAMESPACE).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("refuses malformed coordinates and namespaces (an ambiguous name could collide)", () => {
    expect(() => deriveToolOperationId({ ...coords, callIndex: -1 })).toThrow(OperationIdentityError);
    expect(() => deriveToolOperationId({ ...coords, callIndex: 1.5 })).toThrow(OperationIdentityError);
    expect(() => deriveToolOperationId({ ...coords, threadId: "" })).toThrow(OperationIdentityError);
    expect(() => deriveToolOperationId({ ...coords, assistantTurnId: "a:b" })).toThrow(OperationIdentityError);
    expect(() => nameBasedUuidV5("not-a-uuid", "x")).toThrow(OperationIdentityError);
  });

  it("the identity file names no Preparation / baseline concept, so the W4-C name-based-UUID fence stays green", async () => {
    const source = await readFile(IDENTITY_FILE, "utf8");
    expect(source).not.toMatch(/preparation|baseline/i);
    expect(source).toMatch(/createHash\("sha1"\)/);
  });
});

describe("W10-T operation identity — owner-side deduplication after an ambiguous timeout", () => {
  let owner: FakeOwnerCommand;
  beforeAll(async () => {
    owner = await startFakeOwnerCommand();
  });
  afterAll(async () => {
    await owner.close();
  });

  it("a duplicate execute with the same operationId after an ambiguous timeout commits exactly once", async () => {
    const port = createOwnerCommandPort({
      planner: createOwnerHttpClient({ baseUrl: owner.baseUrl, credential: "planner-pair-secret", timeoutMs: 200 }),
    });
    const operationId = deriveToolOperationId(coords);
    const invocation = {
      toolName: "planner.move_task",
      toolVersion: 1,
      operationId,
      scope: { userId: "22222222-2222-4222-8222-222222222222", preparationId: null },
      args: { taskId: "44444444-4444-4444-8444-444444444444" },
      confirmation: { mode: "confirm_required" as const, confirmedAt: "2026-03-10T09:15:00.000Z" },
    };
    const target = { owner: "planner", path: "/v1/internal/planner/ai-tools/move-task" };
    owner.script("commit-then-hang");
    await expect(port.execute(target, invocation)).resolves.toEqual({ kind: "ambiguous", reason: "timeout" });
    await expect(port.execute(target, invocation)).resolves.toEqual({ kind: "committed" });
    expect(owner.attempts(operationId)).toBe(2);
    expect(owner.committed()).toEqual([operationId]);
  });
});
