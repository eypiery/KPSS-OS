// Agent Office V3: the Claude Manager + worker instances, the Budget/Limit Governor panel, the team conversation —
// derived only from real records (local) or the labelled demo story, never from a model's hidden reasoning.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DEMO_SCRIPT, DemoAdapter } from "../server/adapters/demo";
import { LocalAdapter } from "../server/adapters/local";
import { mapOrchestratorEvent } from "../server/adapters/local-normalize";
import { computeGovernor, instanceCount, ledgerCall } from "../shared/governor";
import { deriveCrew } from "../shared/crew";
import { MAX_MESSAGES, deriveMessages, deriveTeam } from "../shared/team";
import { SnapshotSchema, emptySnapshot, type Snapshot } from "../shared/snapshot";
import type { OfficeEvent } from "../shared/events";
import { MANAGER_SPOT, ROOMS, deskOf, hitTestActors, roomOf, workerSeat, workerTarget } from "../src/pixel/scene";
import { GovernorPanel } from "../src/components/GovernorPanel";
import { MessageFeed } from "../src/components/MessageFeed";
import { AgentDrawer } from "../src/components/AgentDrawer";
import { NOW, defaultFixture, iso, makeRoot, task } from "./fixtures/make-root";

const GOV_CONFIG = {
  windowHours: 5,
  workers: { $comment: "x", claude: 1, gemini: 2, codex: 1 },
  budget: { $comment: "x", claude: { callsPerWindow: 60, managerReserve: 8, conserveAtPercent: 60 }, codex: { callsPerWindow: 30 } },
  conserve: { claudeFallbackAfterMinutes: 10 },
};
const H = 3_600_000;
const noop = () => {};

function demoAt(ticks: number, step = 400) {
  let now = NOW;
  const a = new DemoAdapter({ now: () => now, schedule: () => setTimeout(() => {}, 1e9) });
  for (let i = 0; i < ticks; i++) {
    now += step;
    a.tick();
  }
  return { snapshot: a.getSnapshot(), events: a.getEventsSince(null).events, now };
}
const tickOf = (pred: (s: (typeof DEMO_SCRIPT)[number]) => boolean) => DEMO_SCRIPT.findIndex(pred) + 1;

/* ----------------------------------------------------------------------------------- governor ---- */

describe("Budget/Limit Governor (read-only mirror of lib/governor.mjs)", () => {
  const calls = (n: number, provider: "claude" | "gemini" | "codex", kind: "manager" | "worker", start = NOW - H) => Array.from({ length: n }, (_, i) => ({ at: start + i * 1000, provider, kind }));

  it("counts measured calls in the rolling window against the INTERNAL conservative limits (never a quota)", () => {
    const g = computeGovernor({ config: GOV_CONFIG, managerProvider: "claude", slots: 3, calls: [...calls(30, "claude", "worker"), ...calls(6, "claude", "manager"), ...calls(9, "gemini", "worker"), ...calls(3, "claude", "worker", NOW - 6 * H)], now: NOW })!;
    expect(g.limitKind).toBe("internal-conservative");
    expect(g.providers.claude).toMatchObject({ used: 36, managerUsed: 6, workerUsed: 30, cap: 60, reserve: 8, conserveAt: 36, level: "CONSERVE", workerCap: 1 });
    expect(g.conserving).toBe(true);
    // a provider without a configured limit shows its measured calls and no cap — nothing is estimated
    expect(g.providers.gemini).toMatchObject({ used: 9, cap: null, level: "OK", workerCap: 2 });
    expect(g.providers.codex).toMatchObject({ used: 0, cap: 30, level: "OK" });
    expect(g.slots).toBe(3);
    expect(g.claudeFallbackAfterMinutes).toBe(10);
  });

  it("levels: MANAGER_ONLY inside the Manager reserve, EXHAUSTED at the limit, with the time workers get room again", () => {
    const only = computeGovernor({ config: GOV_CONFIG, calls: calls(53, "claude", "worker"), now: NOW })!;
    expect(only.providers.claude.level).toBe("MANAGER_ONLY");
    // the (53 - 52)th oldest call leaves the window first
    expect(only.providers.claude.workerRoomAt).toBe(new Date(NOW - H + 1000 + 5 * H).toISOString());
    expect(computeGovernor({ config: GOV_CONFIG, calls: calls(60, "claude", "worker"), now: NOW })!.providers.claude.level).toBe("EXHAUSTED");
    expect(computeGovernor({ config: GOV_CONFIG, calls: calls(10, "claude", "worker"), now: NOW })!.providers.claude).toMatchObject({ level: "OK", workerRoomAt: null });
  });

  it("no governor block (a pre-Manager orchestrator) = no governor; only live cooldowns show", () => {
    expect(computeGovernor({ config: null, calls: [], now: NOW })).toBeNull();
    const g = computeGovernor({ config: GOV_CONFIG, calls: [], cooldowns: { claude: { until: iso(-1000), reason: "rate_limit" }, codex: { until: iso(60_000), reason: "quota" } }, now: NOW })!;
    expect(g.providers.claude.cooldownUntil).toBeNull();
    expect(g.providers.codex).toMatchObject({ cooldownUntil: iso(60_000), cooldownReason: "quota" });
  });

  it("ledger rows: only real providers, a lead role counts as the Manager's", () => {
    expect(ledgerCall({ at: iso(0), provider: "claude", role: "lead" })).toMatchObject({ kind: "manager" });
    expect(ledgerCall({ at: iso(0), provider: "gemini", kind: "worker" })).toMatchObject({ kind: "worker" });
    expect(ledgerCall({ at: iso(0), provider: "gpt" })).toBeNull();
    expect(ledgerCall({ at: "not a date", provider: "claude" })).toBeNull();
    expect(ledgerCall("garbage")).toBeNull();
  });

  it("instances shown = the worker cap, or every instance actually seen (never fewer than one)", () => {
    const g = computeGovernor({ config: GOV_CONFIG, calls: [], now: NOW });
    expect(instanceCount("gemini", g)).toBe(2);
    expect(instanceCount("claude", g)).toBe(1);
    expect(instanceCount("codex", null)).toBe(1);
    expect(instanceCount("codex", g, [{ task: "T", worker: "codex#3", provider: "codex", step: null, slot: null, since: null }])).toBe(3);
  });
});

/* ------------------------------------------------------------------------------ local adapter ---- */

describe("local adapter V3: governor records, worker instances, task titles", () => {
  const write = (root: string, rel: string, value: unknown) => {
    const f = path.join(root, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, typeof value === "string" ? value : JSON.stringify(value));
  };
  function root() {
    const fx = defaultFixture();
    fx.runner = { ...fx.runner!, active: [{ id: "W4-H-T02", step: "implement", slot: 1, since: iso(-60_000), provider: "gemini", worker: "gemini#2" }] };
    fx.tasks = [...fx.tasks!.filter((t) => t.id !== "W4-H-T03"), task("W4-H-T03", { status: "ready", title: "Kaynak çözücüyü HTTP katmanından ayır" })];
    fx.events = [
      ...fx.events!,
      { at: iso(-50_000), type: "provider.call", provider: "gemini", role: "implementer", ok: true, ms: 900, task: "W4-H-T02", worker: "gemini#2", depth: "standard" },
      { at: iso(-40_000), type: "governor.wait", id: "W4-H-T03", kind: "cap", reason: "waits for a free gemini worker (cap 2)" },
      { at: iso(-30_000), type: "handoff.created", id: "W4-H-T01", attempt: 1, to: null, handoff: { taskId: "W4-H-T01", attempt: 1, provider: "gemini", role: "IMPLEMENTER", status: "done", worker: { id: "gemini#1", depth: "light", model: null }, summary: "Resolver eklendi;\nbütün kapılar geçti", changedFiles: ["a.ts"], tests: [{ name: "unit", status: "pass" }], commit: "a".repeat(40), decisions: [], risks: [], reviewerNeeds: [], nextDependency: null, failure: null, next: { action: "none", to: null } } },
    ];
    const r = makeRoot(fx);
    const cfg = JSON.parse(fs.readFileSync(path.join(r, "config", "orchestration.json"), "utf8"));
    write(r, "config/orchestration.json", { ...cfg, concurrency: { implementers: 3 }, roles: { lead: { providers: ["claude"] } }, governor: GOV_CONFIG });
    const ledger = [
      ...Array.from({ length: 12 }, (_, i) => ({ at: iso(-H + i * 1000), provider: "claude", role: "implementer", kind: "worker", ok: true })),
      { at: iso(-20_000), provider: "claude", role: "lead", kind: "manager", ok: true },
      { at: iso(-50_000), provider: "gemini", role: "implementer", kind: "worker", ok: true, worker: "gemini#2" },
      { at: iso(-7 * H), provider: "claude", role: "implementer", kind: "worker", ok: true }, // outside the window
      "not json",
    ];
    write(r, "state/budget/calls.jsonl", ledger.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n");
    write(r, "state/governor.json", { waits: { "W4-H-T03": { key: "x", kind: "cap", reason: "waits for a free gemini worker (cap 2)", at: iso(-40_000) }, "W4-H-T01": { key: "y", kind: "cap", reason: "stale", at: iso(-90_000) } } });
    return r;
  }

  it("reads the governor (window, levels, live cooldown, waits of OPEN tasks only) into a valid snapshot", async () => {
    const { snapshot } = await new LocalAdapter({ root: root(), now: () => NOW, git: async () => null }).refresh();
    expect(SnapshotSchema.safeParse(snapshot).success).toBe(true);
    const g = snapshot.governor!;
    expect(g).toMatchObject({ limitKind: "internal-conservative", windowHours: 5, conserveProvider: "claude", slots: 3 });
    expect(g.providers.claude).toMatchObject({ used: 13, managerUsed: 1, cap: 60, level: "OK", cooldownReason: "rate_limit" });
    expect(g.providers.gemini).toMatchObject({ used: 1, cap: null, workerCap: 2 });
    expect(g.waits.map((w) => w.task)).toEqual(["W4-H-T03"]);
  });

  it("carries the runner's worker instance, the task titles and the Manager-era handoff/worker fields", async () => {
    const { snapshot, events } = await new LocalAdapter({ root: root(), now: () => NOW, git: async () => null }).refresh();
    expect(snapshot.runnerActive).toEqual([{ task: "W4-H-T02", worker: "gemini#2", provider: "gemini", step: "implement", slot: "slot-1", since: iso(-60_000) }]);
    expect(snapshot.taskTitles?.["W4-H-T03"]).toBe("Kaynak çözücüyü HTTP katmanından ayır");
    expect(events.find((e) => e.event === "PROVIDER_CALL" && e.worker)).toMatchObject({ worker: "gemini#2", metadata: expect.objectContaining({ depth: "standard" }) });
    expect(events.find((e) => e.event === "GOVERNOR_WAIT")).toMatchObject({ task: "W4-H-T03", status: "cap", provider: "system" });
    // only the first line of model-written text is ever shown
    const h = events.find((e) => e.event === "HANDOFF_CREATED")!;
    expect(h).toMatchObject({ worker: "gemini#1", metadata: expect.objectContaining({ summary: "Resolver eklendi;", next: { action: "none", to: null }, depth: "light" }) });
    const team = deriveTeam(snapshot, events, NOW);
    expect(team.workers.find((w) => w.id === "gemini#2")).toMatchObject({ state: "ACTIVE", task: "W4-H-T02", role: "IMPLEMENTER" });
    expect(team.workers.find((w) => w.id === "gemini#1")?.state).toBe("IDLE");
    expect(team.workers.find((w) => w.id === "claude#1")?.state).toBe("COOLDOWN");
    expect(team.pools.gemini).toMatchObject({ cap: 2, instances: 2, active: 1, idle: 1, waiting: 1 });
  });

  it("a worker id that is not the governor's shape is dropped, never shown", () => {
    const [e] = mapOrchestratorEvent({ at: iso(0), type: "provider.call", provider: "gemini", role: "implementer", ok: true, worker: "../../etc/passwd" }, "x", 3);
    expect(e!.worker).toBeNull();
  });
});

/* ------------------------------------------------------------------------------------- team ---- */

describe("team: one Manager, separate worker instances, active / idle / cooldown / blocked", () => {
  it("parallel Gemini instances while Claude cools down; the governor holds the HIGH task back", () => {
    const { snapshot, events, now } = demoAt(tickOf((s) => s.event === "GOVERNOR_WAIT"));
    const t = deriveTeam(snapshot, events, now);
    expect(t.workers.map((w) => w.id)).toEqual(["claude#1", "gemini#1", "gemini#2", "codex#1"]);
    expect(t.workers.find((w) => w.id === "gemini#1")).toMatchObject({ state: "ACTIVE", task: "DEMO-T02", role: "IMPLEMENTER" });
    expect(t.workers.find((w) => w.id === "gemini#2")).toMatchObject({ state: "ACTIVE", task: "DEMO-T03", depth: "light" });
    expect(t.workers.find((w) => w.id === "claude#1")).toMatchObject({ state: "COOLDOWN" });
    expect(t.manager.state).toBe("COOLDOWN");
    expect(t.totals).toMatchObject({ active: 2, cooldown: 1, idle: 1, blocked: 0, waiting: 1, workers: 4 });
    expect(snapshot.governor?.waits[0]).toMatchObject({ task: "DEMO-T04", kind: "availability" });
  });

  it("the Manager reviews, triages and blocks — it never holds an implementer seat", () => {
    const review = demoAt(tickOf((s) => s.event === "LEAD_REVIEW_STARTED"));
    expect(deriveTeam(review.snapshot, review.events, review.now).manager).toMatchObject({ state: "REVIEWING", target: "DEMO-S1" });
    const triage = demoAt(tickOf((s) => s.event === "LEAD_REVIEW_STARTED" && s.task === "DEMO-T01"));
    const tt = deriveTeam(triage.snapshot, triage.events, triage.now);
    expect(tt.manager).toMatchObject({ state: "TRIAGE", target: "DEMO-T01" });
    expect(tt.workers.some((w) => w.role === "LEAD")).toBe(false);
    const blocked = demoAt(DEMO_SCRIPT.length - 1);
    const bt = deriveTeam(blocked.snapshot, blocked.events, blocked.now);
    expect(bt.manager).toMatchObject({ state: "BLOCKED", lastDecision: expect.objectContaining({ text: "BLOCK · DEMO-S2", tone: "bad" }) });
    expect(bt.totals.blocked).toBe(0); // the Manager's verdict is not a worker's blocker
  });

  it("a verifier role runs on a free instance of its provider; the implementer instance waits while it is verified", () => {
    const { snapshot, events, now } = demoAt(tickOf((s) => s.event === "TEST_STARTED" && s.task === "DEMO-T02"));
    const t = deriveTeam(snapshot, events, now);
    expect(t.workers.find((w) => w.id === "codex#1")).toMatchObject({ state: "ACTIVE", role: "TESTER", task: "DEMO-T02" });
    expect(t.workers.find((w) => w.id === "gemini#1")).toMatchObject({ state: "ACTIVE", role: "IMPLEMENTER", activity: "WAITING", note: "doğrulanıyor: test" });
  });

  it("a worker blocked on a task shows BLOCKED on that instance", () => {
    const s = emptySnapshot("local", "x");
    s.runnerActive = [];
    s.providers.codex = { ...s.providers.codex, activity: "BLOCKED", role: "IMPLEMENTER", task: "T9" };
    s.blocker = { category: "scope", reason: "out of scope", humanDecision: null, tasks: ["T9"], at: iso(0), provider: "codex" };
    const t = deriveTeam(s, [], NOW);
    expect(t.workers.find((w) => w.id === "codex#1")).toMatchObject({ state: "BLOCKED", task: "T9" });
    expect(t.pools.codex.blocked).toBe(1);
  });
});

/* --------------------------------------------------------------------------------- messages ---- */

describe("team conversation: who gave whom what, who answered", () => {
  it("assignments come from the Manager to an instance, handoffs and results go back to it, the governor explains waits", () => {
    const { snapshot, events } = demoAt(tickOf((s) => s.event === "HANDOFF_CREATED" && s.task === "DEMO-T02"));
    const m = deriveMessages(snapshot, events);
    const assign = m.find((x) => x.kind === "ASSIGN" && x.task === "DEMO-T03")!;
    expect(assign).toMatchObject({ from: { kind: "manager", label: "Claude Manager" }, to: { id: "gemini#2", label: "Gemini#2" }, detail: "Demo: yardımcı fonksiyona birim testleri ekle" });
    const handoff = m.find((x) => x.kind === "HANDOFF" && x.task === "DEMO-T02")!;
    expect(handoff).toMatchObject({ from: { id: "gemini#1" }, to: { kind: "manager" }, detail: "Hata mesajları Türkçeleşti; anahtarlar değişmedi, bağımsız test geçti" });
    expect(handoff.text).toContain("1 dosya · 2/2 kontrol geçti");
    expect(m.find((x) => x.kind === "WAIT")).toMatchObject({ from: { kind: "governor" }, to: { kind: "manager" }, task: "DEMO-T04" });
    expect(m.find((x) => x.kind === "ESCALATION")).toMatchObject({ from: { kind: "manager" }, to: { provider: "claude" }, task: "DEMO-T01" });
    expect(m.find((x) => x.kind === "RESULT" && x.text.startsWith("Test kaldı"))).toMatchObject({ to: { kind: "manager" }, tone: "bad" });
    // newest first
    expect(m.every((x, i) => i === 0 || Date.parse(m[i - 1]!.at) >= Date.parse(x.at))).toBe(true);
  });

  it("never shows reasoning: only event fields and task titles, one line, bounded", () => {
    const s = emptySnapshot("local", "x");
    s.taskTitles = { T1: "Gerçek görev başlığı" };
    const secret = "INTERNAL CHAIN OF THOUGHT: I think the user wants…";
    const evs: OfficeEvent[] = Array.from({ length: 90 }, (_, i) => ({ id: `e${i}`, timestamp: iso(i * 1000), event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", task: "T1", attempt: i, worker: "gemini#1", metadata: { reasoning: secret, prompt: secret, transcript: secret } }));
    evs.push({ id: "h", timestamp: iso(100_000), event: "HANDOFF_CREATED", provider: "gemini", task: "T1", worker: "gemini#1", metadata: { summary: "line one\nline two ".repeat(40), reasoning: secret } });
    const m = deriveMessages(s, evs);
    expect(m.length).toBe(MAX_MESSAGES);
    const all = JSON.stringify(m);
    expect(all).not.toContain("CHAIN OF THOUGHT");
    for (const x of m) {
      expect(x.text.length).toBeLessThanOrEqual(200);
      expect((x.detail ?? "").length).toBeLessThanOrEqual(200);
      expect(x.text + (x.detail ?? "")).not.toMatch(/\n/);
    }
    expect(m.find((x) => x.kind === "ASSIGN")?.detail).toBe("Gerçek görev başlığı");
  });

  it("an instance is never guessed: without a worker id the provider is named as a provider", () => {
    const s = emptySnapshot("local", "x");
    const m = deriveMessages(s, [{ id: "a", timestamp: iso(0), event: "AGENT_ASSIGNED", provider: "codex", role: "IMPLEMENTER", task: "T5" }]);
    expect(m[0]!.to).toMatchObject({ id: "codex", label: "Codex worker" });
  });
});

/* ------------------------------------------------------------------------------------ office ---- */

describe("office V3: the Manager has its own office; worker instances have their own desks", () => {
  it("the Manager always stands in the YÖNETİCİ office, workers in the rooms of their stations", () => {
    expect(ROOMS.lead.label).toBe("YÖNETİCİ");
    expect(roomOf(MANAGER_SPOT)).toBe("lead");
    for (const p of ["claude", "gemini", "codex"] as const) for (const n of [1, 2]) expect(roomOf(workerSeat(p, n))).toBe("dev");
    expect(deskOf("gemini", 3)).toBeNull();
    expect(workerSeat("gemini", 2).y).toBeGreaterThan(workerSeat("gemini", 1).y);
    expect(roomOf(workerTarget("codex", 2, "qa", 0))).toBe("qa");
    expect(roomOf(workerTarget("claude", 1, "lounge", 0))).toBe("lounge");
    // a second instance waits at its own desk when idle (the desk rows stay readable)
    for (const t of [0, 13_000, 26_000, 40_000]) expect(workerTarget("gemini", 2, "floor", t)).toEqual(workerSeat("gemini", 2));
    expect(hitTestActors({ manager: MANAGER_SPOT, "gemini#2": workerSeat("gemini", 2) }, MANAGER_SPOT.x, MANAGER_SPOT.y - 10)).toBe("manager");
  });

  it("every demo step: one Manager actor at its office, at most two drawn instances per provider, packets only between actors", () => {
    let now = NOW;
    const a = new DemoAdapter({ now: () => now, schedule: () => setTimeout(() => {}, 1e9) });
    const kinds = new Set<string>();
    for (let i = 0; i < DEMO_SCRIPT.length; i++) {
      now += 300;
      a.tick();
      const crew = deriveCrew(a.getSnapshot(), a.getEventsSince(null).events, now + 200);
      expect(crew.manager).toMatchObject({ id: "manager", manager: true, station: "lead" });
      expect(crew.workers.every((w) => w.n <= 2 && !w.manager)).toBe(true);
      const ids = new Set(["manager", "governor", ...crew.workers.map((w) => w.id)]);
      for (const p of crew.packets) {
        expect(ids.has(p.from) && ids.has(p.to)).toBe(true);
        kinds.add(`${p.kind}:${p.from === "manager" ? "manager" : p.from.split("#")[0]}`);
      }
    }
    expect(kinds.has("ASSIGN:manager")).toBe(true);
    expect([...kinds].some((k) => k.startsWith("HANDOFF:"))).toBe(true);
  });
});

/* -------------------------------------------------------------------------------------- UI ---- */

describe("UI V3 panels", () => {
  it("the Governor panel says the numbers are internal limits, shows a cap only where one is configured", () => {
    const g = computeGovernor({ config: GOV_CONFIG, managerProvider: "claude", slots: 3, calls: [{ at: NOW - 1000, provider: "claude", kind: "manager" }], waits: [{ task: "T4", kind: "cap", reason: "waits for a free gemini worker (cap 2)", at: iso(-5000) }], now: NOW });
    const html = renderToStaticMarkup(<GovernorPanel gov={g} now={NOW} />);
    for (const k of ["Bütçe / Limit Governor", "5 sa pencere", "1<span class=\"muted\"> / 60 çağrı", "çağrı · limit yok", "Manager 1 · worker 0", "rezerv 8", "Bekletilen görevler · 1", "T4", "iç, muhafazakâr limitleridir", "abonelik kotası değil", "tahmin edilmez"]) expect(html).toContain(k);
    expect(renderToStaticMarkup(<GovernorPanel gov={null} now={NOW} />)).toContain("Governor kaydı yok");
  });

  it("the conversation lists from → to with the task message", () => {
    const { snapshot, events } = demoAt(30);
    const html = renderToStaticMarkup(<MessageFeed snapshot={snapshot} events={events} onSelect={noop} />);
    for (const k of ["Ekip yazışması", "Claude Manager", "Gemini#1", "Görev: DEMO-T01", "Demo: form doğrulamasını yardımcı fonksiyona taşı", "escalation"]) expect(html).toContain(k);
    expect(renderToStaticMarkup(<MessageFeed snapshot={emptySnapshot("local", "x")} events={[]} onSelect={noop} />)).toContain("Henüz yazışma yok");
  });

  it("the Manager drawer is the Manager's (decisions, reserve), a worker drawer is that instance's", () => {
    const { snapshot, events, now } = demoAt(tickOf((s) => s.event === "GOVERNOR_WAIT"));
    const mgr = renderToStaticMarkup(<AgentDrawer actor="manager" snapshot={snapshot as Snapshot} events={events} now={now} onClose={noop} />);
    for (const k of ["CLAUDE MANAGER", "kod yazmaz", "Son karar", "Karar sayısı", "Manager çağrıları", "rezerv 8"]) expect(mgr).toContain(k);
    expect(mgr).not.toContain("Değişen dosyalar");
    const w = renderToStaticMarkup(<AgentDrawer actor="gemini#2" snapshot={snapshot} events={events} now={now} onClose={noop} />);
    for (const k of ["GEMINI#2", "Instance", "gemini#2 · aktif", "DEMO-T03", "Demo: yardımcı fonksiyona birim testleri ekle", "light", "slot-2"]) expect(w).toContain(k);
  });
});
