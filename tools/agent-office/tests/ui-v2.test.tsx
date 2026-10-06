// UI V2 (static render): LIVE/HISTORY presentation, control surface, confirmation modals, blocker banner,
// safe-stop banners, provider cards V2 and the agent detail drawer.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Office } from "../src/App";
import { AgentDrawer, RECENT, relevantEvents } from "../src/components/AgentDrawer";
import { BlockerBanner, HistoryBanner, StopBanner } from "../src/components/Banners";
import { ContinueModal, ControlBar, StopModal } from "../src/components/Controls";
import { OpsPanel } from "../src/components/OpsPanel";
import { TopBar } from "../src/components/TopBar";
import { DemoAdapter } from "../server/adapters/demo";
import { demoControlPlane } from "../server/control/factory";
import { emptySnapshot, type Snapshot } from "../shared/snapshot";
import type { ControlState } from "../shared/control";
import type { OfficeEvent } from "../shared/events";

const NOW = Date.parse("2026-10-05T19:50:00.000Z");
const iso = (o: number) => new Date(NOW + o).toISOString();
const noop = () => {};

function demo(ticks: number) {
  const a = new DemoAdapter({ now: () => NOW, schedule: () => setTimeout(() => {}, 1e9) });
  for (let i = 0; i < ticks; i++) a.tick();
  const control = demoControlPlane(a).state();
  return { snapshot: a.getSnapshot(), events: a.getEventsSince(null).events, control };
}

function control(patch: Partial<ControlState> = {}): ControlState {
  const ok = { enabled: true, code: null, reason: null };
  return {
    mode: "local",
    available: true,
    reason: null,
    commands: { continue: "npm run agents:continue", stop: "npm run agents:stop", status: "npm run agents:status" },
    actions: { continue: ok, stop: ok, status: ok },
    inFlight: { continue: null, stop: null, status: null },
    last: { continue: null, stop: null, status: null },
    audit: [],
    ...patch,
  };
}

function blockedSnapshot(): Snapshot {
  const s = emptySnapshot("local", "control/.agent-orchestration");
  s.source.state = "ONLINE";
  s.supervisor.status = "BLOCKED";
  s.session.id = "cs-1";
  s.work.wave = 4;
  s.blocker = { category: "other", reason: "Lead Engineer BLOCK: resolver / HTTP transaction contradiction", humanDecision: "decide which source is authoritative", tasks: [], at: iso(-120_000), wave: 4, slice: "W4-I", provider: "claude" };
  return s;
}

describe("top bar: status, session, LIVE / HISTORY", () => {
  it("shows DURUM, OTURUM, WAVE / SLICE, GÖREV, SÜRE and a CANLI indicator (Turkish)", () => {
    const { snapshot } = demo(20);
    const html = renderToStaticMarkup(<TopBar snapshot={snapshot} connection="open" now={NOW} view="LIVE" onView={noop} />);
    for (const k of ["Durum", "ÇALIŞIYOR", "Oturum", "Wave / Slice", "Görev", "Süre", "CANLI", "GEÇMİŞ", "demo-session-0", "W9 / DEMO-S1", "DEMO DATA"]) expect(html).toContain(k);
    expect(html).toMatch(/livepill is-live/);
  });

  it("makes HISTORY VIEW unmistakable", () => {
    const { snapshot, events, control: c } = demo(20);
    const html = renderToStaticMarkup(<Office snapshot={snapshot} events={events} control={c} connection="open" initialNow={NOW} initialView="HISTORY" />);
    expect(html).toContain("GEÇMİŞ GÖRÜNÜMÜ");
    expect(html).toContain("view-history");
    expect(html).toContain("Ofis, ekip ve üst bar hâlâ güncel durumu gösterir");
  });

  it("history banner names the last dry run when the source has one", () => {
    const s = blockedSnapshot();
    s.history = { lastDryRun: { at: iso(-5000), wave: 4, outcome: "WOULD_BLOCK", proposedSlice: "W4-I", haltCategory: "other", haltReason: "x" } };
    const html = renderToStaticMarkup(<HistoryBanner snapshot={s} view="HISTORY" historyCount={7} />);
    expect(html).toContain("Son dry run");
    expect(html).toContain("W4-I");
    expect(renderToStaticMarkup(<HistoryBanner snapshot={s} view="LIVE" historyCount={7} />)).toBe("");
  });

  it("timeline offers TÜMÜ CANLI GEÇMİŞ CLAUDE GEMINI CODEX HATALAR GIT KONTROL SUPERVISOR, a search and an order toggle", () => {
    const { snapshot, events, control: c } = demo(20);
    const html = renderToStaticMarkup(<Office snapshot={snapshot} events={events} control={c} connection="open" initialNow={NOW} initialView="LIVE" />);
    for (const f of ["TÜMÜ", "CANLI", "GEÇMİŞ", "CLAUDE", "GEMINI", "CODEX", "HATALAR", "GIT", "KONTROL", "SUPERVISOR"]) expect(html).toContain(`>${f}<`);
    expect(html).toContain('type="search"');
    expect(html).toContain("EN YENİ ↓");
  });
});

describe("blocker UX", () => {
  it("renders BLOCKED as a banner with where, what, since and the recommended next action", () => {
    const html = renderToStaticMarkup(<BlockerBanner snapshot={blockedSnapshot()} now={NOW} />);
    // the slice-level BLOCK of the Manager's provider is the Claude Manager's own verdict
    for (const k of ["BLOCKED", "W4 / W4-I", "resolver / HTTP transaction contradiction", "Kategori", "other", "Kimde", "CLAUDE MANAGER", "Başlangıç", "2m 00s", "Önerilen sonraki adım", "decide which source is authoritative", "oturum durdu"]) expect(html).toContain(k);
    expect(html).toContain('role="alert"');
  });

  it("does not invent fields the source does not have", () => {
    const s = blockedSnapshot();
    s.blocker = { category: null, reason: "something", humanDecision: null, tasks: [], at: null };
    const html = renderToStaticMarkup(<BlockerBanner snapshot={s} now={NOW} />);
    for (const missing of ["Kategori", "Kimde", "Başlangıç", ">Görev<"]) expect(html).not.toContain(missing);
    expect(renderToStaticMarkup(<BlockerBanner snapshot={emptySnapshot("local", "x")} now={NOW} />)).toBe("");
  });

  it("a Manager BLOCK shows on the Claude Manager card, not on a worker", () => {
    const s = blockedSnapshot();
    s.providers.claude.activity = "BLOCKED";
    const html = renderToStaticMarkup(<OpsPanel snapshot={s} events={[{ id: "b1", timestamp: iso(-120_000), event: "LEAD_BLOCKED", provider: "claude", slice: "W4-I", message: "x" }]} now={NOW} onSelect={noop} />);
    expect(html).toContain("mgr mgr--blocked");
    expect(html).toContain("İNSAN KARARI BEKLİYOR");
    expect(html).not.toContain("inst__row--blocked");
  });
});

describe("control surface", () => {
  it("shows CONTINUE, STATUS and GRACEFUL STOP, disabled with the reason when not allowed", () => {
    const c = control({ actions: { continue: { enabled: false, code: "ALREADY_RUNNING", reason: "The supervisor is already running." }, stop: { enabled: true, code: null, reason: null }, status: { enabled: true, code: null, reason: null } } });
    const html = renderToStaticMarkup(<ControlBar control={c} snapshot={blockedSnapshot()} onFeedback={noop} onOpenStatus={noop} />);
    expect(html).toContain("DEVAM ET");
    expect(html).toContain("DURUM");
    expect(html).toContain("DUR (GÜVENLİ)");
    expect(html).toMatch(/disabled="" title="Supervisor zaten çalışıyor\."/);
  });

  it("STOPPING SAFELY while a stop runs; read-only and unavailable states are explicit", () => {
    expect(renderToStaticMarkup(<ControlBar control={control({ inFlight: { continue: null, stop: iso(0), status: null } })} snapshot={blockedSnapshot()} onFeedback={noop} onOpenStatus={noop} />)).toContain("GÜVENLİ DURDURULUYOR…");
    expect(renderToStaticMarkup(<ControlBar control={{ ...control(), mode: "off" }} snapshot={blockedSnapshot()} onFeedback={noop} onOpenStatus={noop} />)).toContain("SALT OKUNUR");
    expect(renderToStaticMarkup(<ControlBar control={{ ...control(), available: false, reason: "scripts not canonical" }} snapshot={blockedSnapshot()} onFeedback={noop} onOpenStatus={noop} />)).toContain("KONTROL KULLANILAMIYOR");
    expect(renderToStaticMarkup(<ControlBar control={null} snapshot={blockedSnapshot()} onFeedback={noop} onOpenStatus={noop} />)).toBe("");
  });

  it("CONTINUE asks first: current wave, last slice, next expected; a BLOCKED session needs the acknowledgement", () => {
    const s = blockedSnapshot();
    s.session.completedSlices = ["W4-H"];
    const c = control({ actions: { continue: { enabled: true, code: "BLOCKER_NOT_ACKNOWLEDGED", reason: "x" }, stop: { enabled: false, code: "NOTHING_TO_STOP", reason: "x" }, status: { enabled: true, code: null, reason: null } } });
    const html = renderToStaticMarkup(<ContinueModal snapshot={s} control={c} onCancel={noop} onConfirm={noop} />);
    for (const k of ["Otonom geliştirme başlatılsın mı?", "Şu an:", "Wave", "W4", "Son slice", "W4-H", "Sıradaki adım", "Vazgeç", "Başlat", "npm run agents:continue", "Son oturum BLOCKED", "insan kararını verdim"]) expect(html).toContain(k);
    expect(html).toMatch(/btn--go" disabled=""/);
    expect(html.indexOf("data-autofocus")).toBeLessThan(html.indexOf("btn--go"));
  });

  it("GRACEFUL STOP asks first and says the current task reaches a safe point", () => {
    const html = renderToStaticMarkup(<StopModal snapshot={blockedSnapshot()} control={control()} onCancel={noop} onConfirm={noop} />);
    for (const k of ["Güvenli durdurma istensin mi?", "Mevcut görevin güvenli bir noktaya ulaşmasına izin verilir.", "Vazgeç", "Güvenle durdur", "npm run agents:stop", "Hiçbir süreç öldürülmez"]) expect(html).toContain(k);
  });

  it("shows SAFE FOR HUMAN TAKEOVER once the canonical stop reports it", () => {
    const s = blockedSnapshot();
    s.supervisor.status = "PAUSED";
    const finished = new Date().toISOString();
    const c = control({ last: { continue: null, status: null, stop: { action: "stop", startedAt: finished, finishedAt: finished, exitCode: 0, outcome: "SAFE_FOR_HUMAN_TAKEOVER", output: "SAFE FOR HUMAN TAKEOVER", demo: false } } });
    expect(renderToStaticMarkup(<StopBanner snapshot={s} control={c} />)).toContain("SAFE FOR HUMAN TAKEOVER");
    expect(renderToStaticMarkup(<StopBanner snapshot={s} control={c} />)).toContain("insan devralabilir");
    expect(renderToStaticMarkup(<StopBanner snapshot={s} control={control({ inFlight: { continue: null, stop: finished, status: null } })} />)).toContain("GÜVENLİ DURDURULUYOR…");
  });
});

describe("command panel V3", () => {
  it("shows the next step, the Claude Manager, every worker instance with its task message, and the Governor", () => {
    const { snapshot, events } = demo(17);
    const html = renderToStaticMarkup(<OpsPanel snapshot={snapshot} events={events} now={NOW + 5000} onSelect={noop} />);
    for (const k of ["Sıradaki adım", "PROVIDER BEKLENİYOR", "CLAUDE MANAGER", "kod yazmaz", "Son karar", "KABUL · DEMO-S1", "Ekip · 4 worker", "claude#1", "gemini#1", "gemini#2", "codex#1", "UYGULUYOR", "DEMO-T01", "Demo: form doğrulamasını yardımcı fonksiyona taşı", "sınır 2", "Bütçe / Limit Governor", "abonelik kotası değil", "Kuyruk", "Metrikler", "Son handoff"]) expect(html).toContain(k);
    expect(html).toContain("Gemini bekleniyor: DEMO-T01 uyguluyor (deneme 1/3)");
  });

  it("never invents metrics: unknown calls are N/A, a missing handoff says so", () => {
    const s = emptySnapshot("local", "x");
    const html = renderToStaticMarkup(<OpsPanel snapshot={s} events={[]} now={NOW} onSelect={noop} />);
    expect(html).toContain("N/A");
    expect(html).toContain("Handoff yok");
    expect(html).toContain("Governor kaydı yok");
    expect(html).not.toMatch(/token|cost|quota|maliyet/i);
  });
});

describe("agent detail drawer", () => {
  it("shows the full field set and at most the last 20 relevant events, newest first, with scope badges", () => {
    const { snapshot, events } = demo(40);
    const html = renderToStaticMarkup(<AgentDrawer actor="claude" snapshot={snapshot} events={events} now={NOW} onClose={noop} scopeCtx={{ sessionId: "other", startedAt: NOW + 1000, stoppedAt: null, running: true }} />);
    for (const k of ["Provider", "Rol", "Görev", "Görev mesajı", "Wave / Slice", "Deneme", "Worktree", "Başladı", "Health", "Cooldown", "Bu oturumdaki çağrılar", "Commit", "Son olay", "Son 20 olay", "Yazışma", "Handoff", "Değişen dosyalar"]) expect(html).toContain(k);
    expect(html).toContain("GEÇMİŞ"); // events of another session carry the badge
    expect(html).not.toMatch(/prompt/i);
    const rel = relevantEvents(events, "claude", null);
    expect(rel.length).toBeLessThanOrEqual(RECENT);
    expect(rel.every((e, i, a) => i === 0 || Date.parse(a[i - 1]!.timestamp) >= Date.parse(e.timestamp))).toBe(true);
  });

  it("relevant events include hand-overs and the provider's current task, nothing else", () => {
    const e = (p: Partial<OfficeEvent> & Pick<OfficeEvent, "event">, i: number): OfficeEvent => ({ id: `e${i}`, timestamp: iso(i), ...p });
    const evs = [e({ event: "TASK_STARTED", provider: "system", task: "T1" }, 1), e({ event: "TASK_STARTED", provider: "system", task: "T9" }, 2), e({ event: "ESCALATION", provider: "claude", fromProvider: "gemini", toProvider: "claude" }, 3), e({ event: "TEST_STARTED", provider: "codex" }, 4)];
    expect(relevantEvents(evs, "gemini", "T1").map((x) => x.id)).toEqual(["e3", "e1"]);
  });

  it("says Handoff yok instead of inventing one", () => {
    const html = renderToStaticMarkup(<AgentDrawer actor="codex" snapshot={emptySnapshot("local", "x")} events={[]} now={NOW} onClose={noop} />);
    expect(html).toContain("Handoff yok");
    expect(html).toContain("Token N/A");
  });
});
