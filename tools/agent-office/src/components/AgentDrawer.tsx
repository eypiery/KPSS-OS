import { useEffect, useMemo, useRef } from "react";
import { PROVIDERS, workerProvider, type OfficeEvent, type ProviderId } from "../../shared/events";
import { PROVIDER_TITLES, type Handoff, type Snapshot } from "../../shared/snapshot";
import { classifyEvent, type ScopeContext } from "../../shared/scope";
import { deriveMessages, deriveTeam, managerProviderOf } from "../../shared/team";
import { NA, clock, duration, eventDetail, humanize, since, waveLabel } from "../lib/format";

interface Props {
  /** "manager", a worker instance (gemini#2) or a provider. */
  actor: string;
  snapshot: Snapshot;
  events: OfficeEvent[];
  now: number;
  onClose: () => void;
  scopeCtx?: ScopeContext;
}

export const RECENT = 20;

/** Events that concern a provider: its own, hand-overs from/to it, and the task it holds right now. */
export function relevantEvents(events: readonly OfficeEvent[], provider: ProviderId, task: string | null, n = RECENT): OfficeEvent[] {
  const out: OfficeEvent[] = [];
  for (let i = events.length - 1; i >= 0 && out.length < n; i--) {
    const e = events[i]!;
    if (e.provider === provider || e.fromProvider === provider || e.toProvider === provider || (task && e.task === task && (e.provider === "system" || e.provider === "supervisor"))) out.push(e);
  }
  return out;
}

const ROLE_TR: Record<string, string> = { LEAD: "Manager", PLANNER: "planlama", IMPLEMENTER: "uygulama", TESTER: "test", REVIEWER: "review", SPEC_GUARDIAN: "spec guardian", PROPOSER: "slice önerisi" };

/** Which provider an actor id belongs to. */
export function providerOfActor(actor: string, snapshot: Snapshot): ProviderId {
  if (actor === "manager") return managerProviderOf(snapshot);
  return workerProvider(actor) ?? ((PROVIDERS as readonly string[]).includes(actor) ? (actor as ProviderId) : "claude");
}

export function AgentDrawer({ actor, snapshot, events, now, onClose, scopeCtx }: Props) {
  const provider = providerOfActor(actor, snapshot);
  const isManager = actor === "manager";
  const st = snapshot.providers[provider];
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [onClose]);

  const team = useMemo(() => deriveTeam(snapshot, events, now), [snapshot, events, now]);
  const inst = team.workers.find((w) => w.id === actor) ?? null;
  const focusTask = isManager ? team.manager.target : (inst?.task ?? st.task);
  const recent = useMemo(() => relevantEvents(events, provider, focusTask), [events, provider, focusTask]);
  const messages = useMemo(
    () => deriveMessages(snapshot, events).filter((m) => (isManager ? m.from.kind === "manager" || m.to.kind === "manager" : m.from.id === actor || m.to.id === actor || (!inst && (m.from.provider === provider || m.to.provider === provider)))).slice(0, 12),
    [snapshot, events, actor, isManager, inst, provider],
  );
  const latest = recent[0] ?? null;
  // an instance's handoff: of the task it holds, else of the last task it handed off
  const handedOff = inst ? ([...events].reverse().find((e) => e.event === "HANDOFF_CREATED" && e.worker === inst.id)?.task ?? null) : null;
  const handoffTask = focusTask ?? handedOff;
  const handoff: Handoff | null = isManager ? null : (snapshot.handoffs.filter((h) => (handoffTask !== null && h.taskId === handoffTask) || (!inst && h.provider === provider)).at(-1) ?? null);
  const commit = handoff?.commit ?? recent.find((e) => e.event === "COMMIT_CREATED" && e.commit)?.commit ?? null;
  const cooldownLeft = st.cooldownUntil ? Date.parse(st.cooldownUntil) - now : null;
  const gov = snapshot.governor?.providers[provider] ?? null;

  const title = isManager ? "CLAUDE MANAGER" : inst ? inst.id.toUpperCase() : provider.toUpperCase();
  const subtitle = isManager ? "Yönetici · tek · kod yazmaz — karar verir, Governor sınırlarını aşamaz" : PROVIDER_TITLES[provider];

  const rows: [string, string][] = isManager
    ? [
        ["Provider", `${provider.toUpperCase()} (roles.lead)`],
        ["Durum", team.manager.doing ?? "Karar noktası yok — ekibi izliyor"],
        ["Hedef", team.manager.target ?? "—"],
        ["Son karar", team.manager.lastDecision ? `${team.manager.lastDecision.text} · ${clock(team.manager.lastDecision.at)}` : "—"],
        ["Karar sayısı", String(team.manager.decisions)],
        ["Manager çağrıları", gov ? `${gov.managerUsed} (rezerv ${gov.reserve}, ${snapshot.governor?.windowHours ?? "?"} sa pencere)` : NA],
        ["Health", st.health],
        ["Cooldown", cooldownLeft != null && cooldownLeft > 0 ? `${duration(cooldownLeft)} kaldı · ${clock(st.cooldownUntil)}'e kadar${st.cooldownReason ? ` (${st.cooldownReason})` : ""}` : "—"],
      ]
    : [
        ["Provider", `${provider.toUpperCase()} · ${PROVIDER_TITLES[provider]}`],
        ...(inst ? ([["Instance", `${inst.id} · ${inst.state === "ACTIVE" ? "aktif" : inst.state === "IDLE" ? "boş" : inst.state.toLowerCase()}`]] as [string, string][]) : []),
        ["Rol", inst?.role ? (ROLE_TR[inst.role] ?? humanize(inst.role)) : st.role ? (ROLE_TR[st.role] ?? humanize(st.role)) : "—"],
        ["Görev", focusTask ?? "—"],
        ["Görev mesajı", focusTask ? (snapshot.taskTitles?.[focusTask] ?? "—") : "—"],
        ["Wave / Slice", focusTask || st.role ? `${waveLabel(snapshot.work.wave)} / ${st.slice ?? "—"}` : "—"],
        ["Deneme", st.attempt != null && st.task === focusTask ? `${st.attempt}${st.maxAttempts ? ` / ${st.maxAttempts}` : ""}` : "—"],
        ["Adım", inst?.step ?? "—"],
        ["Derinlik", inst?.depth ?? "—"],
        ["Worktree", inst?.slot ?? st.worktree ?? "—"],
        ["Başladı", inst?.since ? `${clock(inst.since)} (${since(inst.since, now)})` : st.startedAt ? `${clock(st.startedAt)} (${since(st.startedAt, now)})` : "—"],
        ["Not", inst?.note ?? "—"],
        ["Health", st.health],
        ["Cooldown", cooldownLeft != null && cooldownLeft > 0 ? `${duration(cooldownLeft)} kaldı · ${clock(st.cooldownUntil)}'e kadar${st.cooldownReason ? ` (${st.cooldownReason})` : ""}` : "—"],
        ["Bu oturumdaki çağrılar", st.callsThisSession != null ? String(st.callsThisSession) : NA],
        ["Commit", commit ? commit.slice(0, 10) : "—"],
        ["Son olay", latest ? `${clock(latest.timestamp)} ${latest.event}` : "—"],
      ];

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className={`drawer drawer--${isManager ? "manager" : provider}`} role="dialog" aria-modal="true" aria-labelledby="drawer-title" onClick={(e) => e.stopPropagation()}>
        <header className="drawer__head">
          <h2 id="drawer-title">{title}</h2>
          <span className="drawer__sub">{subtitle}</span>
          <button ref={closeRef} type="button" className="drawer__close" onClick={onClose} aria-label="Ayrıntıları kapat">
            Kapat
          </button>
        </header>
        <dl className="kv kv--drawer">
          {rows.map(([k, v]) => (
            <div key={k} className="kv__row">
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>

        <h3 className="label">Yazışma</h3>
        {messages.length ? (
          <ol className="drawer__msgs">
            {messages.map((m) => (
              <li key={m.id} className={`tone-${m.tone}`}>
                <span className="mono muted">{clock(m.at)}</span> {m.from.label} → {m.to.label}: {m.text}
                {m.detail ? <span className="muted"> — {m.detail}</span> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted small">Henüz yazışma yok.</p>
        )}

        <h3 className="label">Kullanım</h3>
        <p className="muted small">Token {NA} · Maliyet {NA} · Kalan kota {NA} — orkestratör makine-okunur kullanım kaydetmiyor; hiçbiri tahmin edilmez. Governor yalnızca ölçülen çağrıları sayar.</p>

        {isManager ? null : (
          <>
            <h3 className="label">Handoff</h3>
            {handoff ? <HandoffView h={handoff} /> : <p className="muted">Handoff yok</p>}
          </>
        )}

        <h3 className="label">Son {RECENT} olay</h3>
        <ol className="drawer__events">
          {recent.length ? (
            recent.map((e) => {
              const c = scopeCtx ? classifyEvent(e, scopeCtx) : null;
              return (
                <li key={e.id}>
                  <span className="mono muted">{clock(e.timestamp)}</span> <span className="ev__type">{e.event}</span>
                  {c?.scope === "history" ? <span className="tag tag--history">GEÇMİŞ</span> : null}
                  {c?.dryRun ? <span className="tag tag--dry">DRY RUN</span> : null}
                  {eventDetail(e) ? <span className="muted"> · {eventDetail(e)}</span> : null}
                </li>
              );
            })
          ) : (
            <li className="muted">Bu provider için henüz olay yok.</li>
          )}
        </ol>
      </aside>
    </div>
  );
}

function HandoffView({ h }: { h: Handoff }) {
  return (
    <div className="handoff">
      <p>
        <strong className="mono">{h.taskId}</strong> · {h.status}
        {h.attempt != null ? <span className="muted"> · deneme {h.attempt}</span> : null}
        {h.commit ? <span className="mono"> · {h.commit.slice(0, 10)}</span> : null}
      </p>
      {h.failure ? <p className="handoff__failure small">Son hata: {h.failure}</p> : null}
      <HandoffList title="Değişen dosyalar" items={h.changedFiles} mono />
      <HandoffList title="Testler" items={h.tests.map((t) => `${t.name}: ${t.status}`)} />
      <HandoffList title="Kararlar" items={h.decisions} />
      <HandoffList title="Riskler" items={h.risks} />
      <HandoffList title="Reviewer ihtiyaçları" items={h.reviewerNeeds} />
      {h.nextDependency ? <p className="small">Sıradaki bağımlılık: {h.nextDependency}</p> : null}
      {h.derivedFrom ? <p className="muted small">Kaynak: {h.derivedFrom}</p> : null}
    </div>
  );
}

function HandoffList({ title, items, mono }: { title: string; items: string[]; mono?: boolean }) {
  if (!items.length) return null;
  return (
    <div className="handoff__list">
      <span className="cell__k">{title}</span>
      <ul>
        {items.map((i) => (
          <li key={i} className={mono ? "mono" : undefined}>
            {i}
          </li>
        ))}
      </ul>
    </div>
  );
}
