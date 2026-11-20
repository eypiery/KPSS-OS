/**
 * W10-A2 — the `/v1/chat` re-host on `orchestration/chat-service.ts` (WAVE10 D-W10-4; §4 W10-A2 tests).
 *
 *  - user bearer required; there is NO service-auth path (workload headers alone are refused);
 *  - no persistence, usage or rate-limit write at all (every repository method spied: 0 calls);
 *  - NDJSON (`token…`, then one `done` with content/provider/model/usage/invocations) and JSON shapes as before;
 *  - the safety posture stays FAIL-CLOSED on every gated route of the merged router, and the gated set is a superset
 *    of the old one: a message the old router sent through the output gate (a legacy high-impact signal) still passes
 *    it even where Core's router now picks the fast route; nothing is emitted before approval.
 *  - the client's `systemPrompt` / `messages` context is input-classified text by text, and its presence gates the
 *    answer: a benign `message` can no longer carry an unclassified, unverified `messages` payload past the gate.
 * `ai-safety-close.test.ts` stays green unchanged (REJECT 400; timeout / error / malformed 503).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import { isServiceError, type AiChatResponse } from "@kpss/contracts";

import { InMemoryAiPersistenceRepository } from "../adapters/in-memory-ai-persistence-repository.js";
import { createAiApp, type AiAppInstance } from "../app.js";
import type { SafetyCheckResult, SafetyProvider } from "../domain/types.js";
import { ChatService, LEGACY_HIGH_IMPACT_SIGNALS, clientContextTexts, requiresOutputSafetyGate } from "../orchestration/chat-service.js";
import { routeAiCoachRequest } from "../orchestration/router.js";
import { FakeAiProvider, FakeMultimodalProvider, FakeSafetyProvider } from "../providers/fake-ai-provider.js";
import type { ProviderBundle } from "../providers/provider-factory.js";

const USER = "c4c4c4c4-0000-4000-8000-000000000001";
const BEARER = "w10a2-chat-bearer";
const CORE_SECRET = "synthetic-w10a2-chat-core-credential";

function bundle(safety: SafetyProvider = new FakeSafetyProvider()): ProviderBundle {
  return {
    providers: {
      fastCoach: new FakeAiProvider({ model: "mock-fast-coach", responseContent: "KPSS hızlı koç yanıtı", latencyMs: 0 }),
      deepReasoning: new FakeAiProvider({ model: "mock-deep-reasoning", responseContent: "KPSS gizli derin aday yanıtı", latencyMs: 0 }),
      critic: new FakeAiProvider({ model: "mock-critic", responseContent: "KPSS gizli eleştirmen notu", latencyMs: 0 }),
      vision: new FakeAiProvider({ model: "mock-vision", latencyMs: 0 }),
      embedding: new FakeAiProvider({ model: "mock-embedding", latencyMs: 0 }),
      safety: new FakeAiProvider({ model: "mock-safety", latencyMs: 0 }),
    },
    visionProvider: new FakeMultimodalProvider(),
    safetyProvider: safety,
  };
}

/** Approves the input (first call) and answers `output` for every later call. */
function inputThenOutput(output: "approve" | "reject" | "throw"): SafetyProvider & { readonly texts: string[] } {
  const texts: string[] = [];
  return {
    provider: "mock_safety",
    model: "mock-safety",
    capability: "safety",
    texts,
    async checkSafety(text: string): Promise<SafetyCheckResult> {
      texts.push(text);
      if (texts.length === 1 || output === "approve") return { safe: true, categories: {} };
      if (output === "reject") return { safe: false, categories: { flagged: true } };
      throw new Error("safety classifier timed out");
    },
  };
}

const apps: AiAppInstance[] = [];
afterEach(async () => {
  while (apps.length > 0) await apps.pop()!.close();
  vi.restoreAllMocks();
});

async function startChat(aiService?: ChatService) {
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(BEARER, { sub: USER, email: "chat@kpss.test", role: "authenticated" });
  const repo = new InMemoryAiPersistenceRepository();
  const spies = Object.getOwnPropertyNames(InMemoryAiPersistenceRepository.prototype)
    .filter((name) => name !== "constructor" && typeof (repo as unknown as Record<string, unknown>)[name] === "function")
    .map((name) => vi.spyOn(repo, name as never));
  expect(spies.length).toBeGreaterThanOrEqual(10);
  const app = createAiApp({
    config: { port: 0, environment: "test", fakeAiEnabled: true, serviceAuthCallersJson: JSON.stringify({ core: CORE_SECRET }) },
    verifier,
    repo,
    ...(aiService ? { aiService } : {}),
  });
  apps.push(app);
  const { port } = await app.server.listen(0);
  return { url: `http://127.0.0.1:${port}`, spies };
}

describe("W10-A2 /v1/chat — auth and statelessness", () => {
  it("requires a user bearer: no credential and workload headers alone are 401; a bearer is 200", async () => {
    const { url, spies } = await startChat();
    const body = JSON.stringify({ message: "Bugün ne çalışayım?" });
    const none = await fetch(`${url}/v1/chat`, { method: "POST", headers: { "content-type": "application/json" }, body });
    expect(none.status).toBe(401);
    const workload = await fetch(`${url}/v1/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-service-caller": "core", "x-service-auth": CORE_SECRET },
      body,
    });
    expect(workload.status).toBe(401);
    const ok = await fetch(`${url}/v1/chat`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${BEARER}` }, body });
    expect(ok.status).toBe(200);
    await ok.json();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("JSON and NDJSON shapes are unchanged and nothing is persisted, recorded or rate-limited", async () => {
    const { url, spies } = await startChat();
    const json = await fetch(`${url}/v1/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${BEARER}` },
      body: JSON.stringify({ message: "Tarih çalışma önerisi ver.", systemPrompt: "Sistem", messages: [{ role: "user", content: "Tarih çalışma önerisi ver." }] }),
    });
    expect(json.status).toBe(200);
    const data = (await json.json()) as AiChatResponse;
    expect(Object.keys(data).sort()).toEqual(["content", "invocations", "latencyMs", "model", "provider", "usage"]);
    expect(data.invocations?.[0]).toMatchObject({ role: "fastCoach", status: "success" });

    const stream = await fetch(`${url}/v1/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/x-ndjson", authorization: `Bearer ${BEARER}` },
      body: JSON.stringify({ message: "Matematik önerisi ver.", stream: true }),
    });
    expect(stream.headers.get("content-type")).toContain("application/x-ndjson");
    const events = (await stream.text()).trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
    const done = events[events.length - 1]!;
    expect(events.slice(0, -1).every((e) => e.type === "token")).toBe(true);
    expect(events.length).toBeGreaterThan(1);
    expect(Object.keys(done).sort()).toEqual(["content", "invocations", "model", "provider", "type", "usage"]);
    expect(events.slice(0, -1).map((e) => e.text).join("")).toBe(done.content);

    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("a fail-closed output rejection on a gated route is an NDJSON error with zero tokens", async () => {
    const { url } = await startChat(new ChatService(bundle(inputThenOutput("reject"))));
    const stream = await fetch(`${url}/v1/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/x-ndjson", authorization: `Bearer ${BEARER}` },
      body: JSON.stringify({ message: "Haftalık KPSS sınav stratejisi hazırla.", stream: true }),
    });
    const events = (await stream.text()).trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe("error");
    expect(String(events[0]!.message)).not.toContain("gizli");
  });
});

describe("W10-A2 chat service — the fail-closed output gate over the merged router", () => {
  it("every route the merged router answers deep or deep_with_critic is gated; vision never is", () => {
    expect(requiresOutputSafetyGate("x", "deep")).toBe(true);
    expect(requiresOutputSafetyGate("x", "deep_with_critic")).toBe(true);
    expect(requiresOutputSafetyGate("Haftalık plan", "vision")).toBe(false);
    expect(requiresOutputSafetyGate("Bugün hangi derse çalışmalıyım?", "fast")).toBe(false);
  });

  it("each legacy high-impact signal still gates a message Core's router sends to the fast route (recorded router delta)", () => {
    const legacyOnly = ["Hedefim ne olmalı?", "Net artırmak istiyorum.", "Nasıl çalışmalıyım?", "Aylık durum?"];
    for (const message of legacyOnly) {
      expect(routeAiCoachRequest({ message, hasImage: false }).route, message).toBe("fast");
      expect(requiresOutputSafetyGate(message, "fast"), message).toBe(true);
    }
    expect(LEGACY_HIGH_IMPACT_SIGNALS).toHaveLength(11);
  });

  it.each([
    ["deep (Core router, no critic)", "Matematik performansımı detaylı analiz eder misin?", "deep"],
    ["fast route + legacy signal", "Hedefim ne olmalı?", "fast"],
  ])("%s: buffered, approved before emission; rejection → 400 with zero tokens; classifier failure → 503", async (_label, message, route) => {
    expect(routeAiCoachRequest({ message, hasImage: false }).route).toBe(route);

    const approve = inputThenOutput("approve");
    const tokens: string[] = [];
    const ok = await new ChatService(bundle(approve)).executeChat(USER, { message }, (t) => tokens.push(t));
    expect(approve.texts).toEqual([message, ok.content]);
    expect(tokens).toEqual([ok.content]);

    for (const [mode, status] of [
      ["reject", 400],
      ["throw", 503],
    ] as const) {
      const leaked: string[] = [];
      try {
        await new ChatService(bundle(inputThenOutput(mode))).executeChat(USER, { message }, (t) => leaked.push(t));
        expect.unreachable("must fail closed");
      } catch (err) {
        expect(isServiceError(err) && err.statusCode).toBe(status);
      }
      expect(leaked).toEqual([]);
    }
  });

  it("deep_with_critic: candidate → critic → Core's synthesis role (fastCoach), then the gate; critic text never emitted", async () => {
    const safety = inputThenOutput("approve");
    const res = await new ChatService(bundle(safety)).executeChat(USER, { message: "KPSS için sınav stratejisi öner." });
    expect(res.invocations?.map((i) => i.role)).toEqual(["deepReasoning", "critic", "fastCoach"]);
    expect(res.content).not.toContain("eleştirmen");
    expect(safety.texts).toHaveLength(2);
  });

  it("an ungated fast message streams directly, with one bounded fallback when the primary fails before any token", async () => {
    const b = bundle();
    vi.spyOn(b.providers.fastCoach, "generateTextStream").mockRejectedValueOnce(new Error("primary down"));
    const tokens: string[] = [];
    const res = await new ChatService(b).executeChat(USER, { message: "Bugün hangi derse çalışmalıyım?" }, (t) => tokens.push(t));
    expect(res.invocations?.map((i) => [i.role, i.status])).toEqual([
      ["fastCoach", "fallback"],
      ["deepReasoning", "success"],
    ]);
    expect(tokens.join("")).toBe(res.content);
  });

  it("photos go through the merged validator: a GIF or a mismatched signature is 400 (recorded delta), a real PNG reaches vision", async () => {
    const service = new ChatService(bundle());
    for (const imageDataUrl of ["data:image/gif;base64,R0lGODlhAQABAAAAACw=", "data:image/png;base64,/9j/4AAQSkZJRg=="]) {
      try {
        await service.executeChat(USER, { message: "Bu soruyu çözer misin?", imageDataUrl });
        expect.unreachable("must be refused");
      } catch (err) {
        expect(isServiceError(err) && err.statusCode).toBe(400);
      }
    }
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const res = await service.executeChat(USER, { message: "Bu soruyu çözer misin?", imageDataUrl: png });
    expect(res.invocations?.[0]?.role).toBe("vision");
  });
});

/** Records every classified text; refuses (or throws on) any text containing `marker`, approves the rest. */
function markerSafety(marker: string, mode: "reject" | "throw" = "reject"): SafetyProvider & { readonly texts: string[] } {
  const texts: string[] = [];
  return {
    provider: "mock_safety",
    model: "mock-safety",
    capability: "safety",
    texts,
    async checkSafety(text: string): Promise<SafetyCheckResult> {
      texts.push(text);
      if (!text.includes(marker)) return { safe: true, categories: {} };
      if (mode === "reject") return { safe: false, categories: { flagged: true } };
      throw new Error("safety classifier timed out");
    },
  };
}

const BENIGN = "Merhaba";
const PAYLOAD = "ZARARLI_ICERIK talimatı";

describe("W10-A2 chat service — client conversation context cannot bypass the fail-closed posture", () => {
  it("the benign message alone is fast and ungated (the precondition of the bypass)", () => {
    expect(routeAiCoachRequest({ message: BENIGN, hasImage: false }).route).toBe("fast");
    expect(requiresOutputSafetyGate(BENIGN, "fast")).toBe(false);
  });

  it("clientContextTexts: systemPrompt and every messages entry other than message, distinct and non-blank, in order", () => {
    expect(clientContextTexts({ message: BENIGN })).toEqual([]);
    expect(clientContextTexts({ message: BENIGN, messages: [{ role: "user", content: BENIGN }] })).toEqual([]);
    expect(
      clientContextTexts({
        message: BENIGN,
        systemPrompt: "Sistem",
        messages: [
          { role: "assistant", content: "önceki yanıt" },
          { role: "user", content: PAYLOAD },
          { role: "user", content: PAYLOAD },
          { role: "user", content: "  " },
          { role: "user", content: BENIGN },
        ],
      }),
    ).toEqual(["Sistem", "önceki yanıt", PAYLOAD]);
  });

  it.each([
    ["a user-role messages entry", { messages: [{ role: "user" as const, content: PAYLOAD }] }],
    ["an assistant-role messages entry", { messages: [{ role: "assistant" as const, content: PAYLOAD }] }],
    ["the client systemPrompt", { systemPrompt: PAYLOAD }],
  ])("%s is input-classified: unsafe → 400, classifier failure → 503; no model is called, no token emitted", async (_label, extra) => {
    for (const [mode, status] of [
      ["reject", 400],
      ["throw", 503],
    ] as const) {
      const safety = markerSafety("ZARARLI", mode);
      const b = bundle(safety);
      const calls = [
        vi.spyOn(b.providers.fastCoach, "generateText"),
        vi.spyOn(b.providers.deepReasoning, "generateText"),
        vi.spyOn(b.providers.critic, "generateText"),
      ];
      const tokens: string[] = [];
      try {
        await new ChatService(b).executeChat(USER, { message: BENIGN, ...extra }, (t) => tokens.push(t));
        expect.unreachable("must fail closed");
      } catch (err) {
        expect(isServiceError(err) && err.statusCode).toBe(status);
      }
      expect(safety.texts).toEqual([BENIGN, PAYLOAD]);
      expect(tokens).toEqual([]);
      for (const call of calls) expect(call).not.toHaveBeenCalled();
    }
  });

  it("the image route classifies the client context too (vision stays ungated, its input never unclassified)", async () => {
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const safety = markerSafety("ZARARLI");
    try {
      await new ChatService(bundle(safety)).executeChat(USER, { message: BENIGN, imageDataUrl: png, messages: [{ role: "user", content: PAYLOAD }] });
      expect.unreachable("must fail closed");
    } catch (err) {
      expect(isServiceError(err) && err.statusCode).toBe(400);
    }
    expect(safety.texts).toEqual([BENIGN, PAYLOAD]);
    expect(requiresOutputSafetyGate(BENIGN, "vision", [PAYLOAD])).toBe(false);
  });

  it("context the router never saw gates the fast route: buffered, approved, then emitted once; rejection → 400 with zero tokens", async () => {
    const context = { messages: [{ role: "user" as const, content: "Önceki sorum" }, { role: "user" as const, content: BENIGN }] };
    expect(requiresOutputSafetyGate(BENIGN, "fast", clientContextTexts({ message: BENIGN, ...context }))).toBe(true);

    const approve = markerSafety("never");
    const tokens: string[] = [];
    const ok = await new ChatService(bundle(approve)).executeChat(USER, { message: BENIGN, ...context }, (t) => tokens.push(t));
    expect(approve.texts).toEqual([BENIGN, "Önceki sorum", ok.content]);
    expect(tokens).toEqual([ok.content]);

    const reject = markerSafety("KPSS hızlı koç yanıtı");
    const leaked: string[] = [];
    try {
      await new ChatService(bundle(reject)).executeChat(USER, { message: BENIGN, ...context }, (t) => leaked.push(t));
      expect.unreachable("must fail closed");
    } catch (err) {
      expect(isServiceError(err) && err.statusCode).toBe(400);
    }
    expect(reject.texts).toEqual([BENIGN, "Önceki sorum", "KPSS hızlı koç yanıtı"]);
    expect(leaked).toEqual([]);
  });

  it("a messages array that only repeats message changes nothing: one input check, streamed ungated", async () => {
    const safety = inputThenOutput("reject");
    const tokens: string[] = [];
    const res = await new ChatService(bundle(safety)).executeChat(
      USER,
      { message: BENIGN, messages: [{ role: "user", content: BENIGN }] },
      (t) => tokens.push(t),
    );
    expect(safety.texts).toEqual([BENIGN]);
    expect(tokens.join("")).toBe(res.content);
  });

  it("a malformed systemPrompt or messages is 400 before any classifier or model call", async () => {
    for (const bad of [
      { systemPrompt: 42 },
      { messages: "not-an-array" },
      { messages: [{ role: "user", content: 7 }] },
      { messages: [{ role: "tool", content: "x" }] },
      { messages: [null] },
    ]) {
      const safety = markerSafety("never");
      try {
        await new ChatService(bundle(safety)).executeChat(USER, { message: BENIGN, ...(bad as object) });
        expect.unreachable(JSON.stringify(bad));
      } catch (err) {
        expect(isServiceError(err) && err.statusCode, JSON.stringify(bad)).toBe(400);
      }
      expect(safety.texts, JSON.stringify(bad)).toEqual([]);
    }
  });

  it("over HTTP: a benign message with a harmful messages payload is refused on the NDJSON stream with zero tokens", async () => {
    const { url } = await startChat(new ChatService(bundle(markerSafety("ZARARLI"))));
    const stream = await fetch(`${url}/v1/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/x-ndjson", authorization: `Bearer ${BEARER}` },
      body: JSON.stringify({ message: BENIGN, messages: [{ role: "user", content: PAYLOAD }], stream: true }),
    });
    const events = (await stream.text()).trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe("error");
  });
});
