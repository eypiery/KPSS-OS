import { PROVIDERS, type ProviderId } from "../../shared/events";
import type { GovernorProvider, GovernorState } from "../../shared/snapshot";
import { LEVEL_TR } from "../../shared/team";
import { clock, duration } from "../lib/format";

/**
 * The Budget/Limit Governor as the orchestrator computes it: measured provider CALLS in a rolling window against the
 * orchestrator's own internal conservative limits. Never a subscription quota, never tokens, never an estimate.
 */
export function GovernorPanel({ gov, now }: { gov: GovernorState | null | undefined; now: number }) {
  if (!gov) {
    return (
      <section className="gov" aria-label="Budget/Limit Governor">
        <h2 className="ops__heading">Bütçe / Limit Governor</h2>
        <p className="muted small">Governor kaydı yok — bu orkestratörün config'inde governor bloğu bulunmuyor (Claude Manager öncesi sürüm).</p>
      </section>
    );
  }
  return (
    <section className={`gov${gov.conserving ? " gov--conserving" : ""}`} aria-label="Budget/Limit Governor">
      <header className="gov__head">
        <h2 className="ops__heading">Bütçe / Limit Governor</h2>
        <span className="gov__window mono">{gov.windowHours} sa pencere</span>
        {gov.conserving ? <span className="gov__flag">TASARRUF MODU · {gov.conserveProvider}</span> : null}
      </header>
      <ol className="gov__meters">
        {PROVIDERS.map((p) => (
          <li key={p}>
            <Meter p={p} g={gov.providers[p]} manager={p === gov.conserveProvider} now={now} />
          </li>
        ))}
      </ol>
      <dl className="gov__facts">
        <div>
          <dt>Paralel slot</dt>
          <dd className="mono">{gov.slots ?? "—"}</dd>
        </div>
        <div>
          <dt>Worker sınırı</dt>
          <dd className="mono">{PROVIDERS.map((p) => `${p} ${gov.providers[p].workerCap ?? "—"}`).join(" · ")}</dd>
        </div>
        <div>
          <dt>Claude'a düşme</dt>
          <dd>{gov.claudeFallbackAfterMinutes != null ? `ucuz worker ≥ ${gov.claudeFallbackAfterMinutes} dk yoksa` : "—"}</dd>
        </div>
      </dl>
      {gov.waits.length ? (
        <div className="gov__waits">
          <h3 className="label">Bekletilen görevler · {gov.waits.length}</h3>
          <ul>
            {gov.waits.slice(0, 4).map((w) => (
              <li key={w.task}>
                <span className="mono">{w.task}</span> <span className="gov__kind">{w.kind}</span> <span className="muted">{w.reason}</span> <span className="mono muted">{clock(w.at)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="gov__note">
        Sayılar ölçülen provider <strong>çağrılarıdır</strong> ve orkestratörün <strong>iç, muhafazakâr limitleridir</strong> — abonelik kotası değil. Token, maliyet ve kalan kota görünmez; tahmin edilmez.
      </p>
    </section>
  );
}

function Meter({ p, g, manager, now }: { p: ProviderId; g: GovernorProvider; manager: boolean; now: number }) {
  const cap = g.cap;
  const cooling = g.cooldownUntil && Date.parse(g.cooldownUntil) > now ? g.cooldownUntil : null;
  const pct = (n: number) => `${Math.min(100, (n / (cap ?? 1)) * 100)}%`;
  const tone = g.level === "EXHAUSTED" ? "error" : g.level === "OK" ? "ok" : "warn";
  return (
    <div className={`meter meter--${p}`}>
      <div className="meter__row">
        <span className="meter__name">{p.toUpperCase()}</span>
        <span className="meter__count mono">
          {g.used}
          {cap != null ? <span className="muted"> / {cap} çağrı</span> : <span className="muted"> çağrı · limit yok</span>}
        </span>
        <span className={`meter__level tone-${cap != null ? tone : "neutral"}`}>{cap != null ? LEVEL_TR[g.level] : "ölçülüyor"}</span>
      </div>
      {cap != null ? (
        <div className="meter__track" role="img" aria-label={`${p}: ${g.used} / ${cap} çağrı, ${LEVEL_TR[g.level]}`}>
          {g.reserve ? <span className="meter__reserve" style={{ left: pct(cap - g.reserve), width: pct(g.reserve) }} title={`Manager rezervi: ${g.reserve} çağrı`} /> : null}
          <span className={`meter__fill tone-${tone}`} style={{ width: pct(g.used) }} />
          {g.conserveAt != null && g.conserveAt < cap ? <span className="meter__tick" style={{ left: pct(g.conserveAt) }} title={`Tasarruf eşiği: ${g.conserveAt}`} /> : null}
        </div>
      ) : (
        <div className="meter__track meter__track--open" aria-hidden="true" />
      )}
      <div className="meter__sub muted">
        {manager ? `Manager ${g.managerUsed} · worker ${g.workerUsed}` : `worker ${g.workerUsed}`}
        {g.reserve ? ` · rezerv ${g.reserve}` : ""}
        {g.workerRoomAt ? ` · worker'a yer ${clock(g.workerRoomAt)}` : ""}
        {cooling ? (
          <span className="tone-warn meter__cool">
            {" "}
            · cooldown {duration(Date.parse(cooling) - now)}
            {g.cooldownReason ? ` (${g.cooldownReason})` : ""}
          </span>
        ) : null}
      </div>
    </div>
  );
}
