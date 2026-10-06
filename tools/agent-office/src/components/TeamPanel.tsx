import { PROVIDERS, type ProviderId } from "../../shared/events";
import { PROVIDER_TITLES } from "../../shared/snapshot";
import type { ManagerView, PoolView, TeamView, WorkerView } from "../../shared/team";
import { clock, duration } from "../lib/format";

const WORKER_STATE_TR: Record<WorkerView["state"], string> = { ACTIVE: "aktif", IDLE: "boş", COOLDOWN: "cooldown", BLOCKED: "blocked" };
const ACTIVITY_TR: Record<WorkerView["activity"], string> = {
  IDLE: "BOŞTA",
  PLANNING: "PLANLIYOR",
  IMPLEMENTING: "UYGULUYOR",
  TESTING: "TEST EDİYOR",
  REVIEWING: "REVIEW",
  SPEC_GUARDIAN: "SPEC KONTROLÜ",
  LEAD_REVIEW: "KARAR",
  WAITING: "DOĞRULANIYOR",
  RETRYING: "RETRY",
  COOLDOWN: "COOLDOWN",
  BLOCKED: "BLOCKED",
  DONE: "BİTTİ",
};
const MANAGER_STATE_TR: Record<ManagerView["state"], string> = { IDLE: "İZLİYOR", REVIEWING: "KARAR VERİYOR", TRIAGE: "TRIAGE", BLOCKED: "İNSAN KARARI BEKLİYOR", COOLDOWN: "COOLDOWN" };

/** The Claude Manager: one, read-only — it decides, it never writes code. Styled as command, not as a fourth worker. */
export function ManagerCard({ m, onSelect, now }: { m: ManagerView; onSelect: (id: string) => void; now: number }) {
  const tone = m.state === "BLOCKED" ? "error" : m.state === "COOLDOWN" ? "warn" : m.state === "IDLE" ? "neutral" : "work";
  return (
    <button type="button" className={`mgr mgr--${m.state.toLowerCase()}`} onClick={() => onSelect("manager")} aria-label="Claude Manager ayrıntıları">
      <span className="mgr__crest" aria-hidden="true">
        <svg viewBox="0 0 12 9" width="22" height="17" shapeRendering="crispEdges">
          <g fill="currentColor">
            <rect x="5" y="0" width="2" height="2" />
            <rect x="0" y="1" width="1" height="6" />
            <rect x="11" y="1" width="1" height="6" />
            <rect x="1" y="2" width="1" height="5" />
            <rect x="10" y="2" width="1" height="5" />
            <rect x="4" y="2" width="4" height="5" />
            <rect x="2" y="3" width="8" height="4" />
            <rect x="0" y="8" width="12" height="1" />
          </g>
        </svg>
      </span>
      <span className="mgr__id">
        <span className="mgr__eyebrow">YÖNETİCİ · tek · kod yazmaz</span>
        <span className="mgr__name">CLAUDE MANAGER</span>
        <span className="mgr__duty">Görevi böler, worker ve derinlik seçer, takeover/BLOCK kararı verir. Governor sınırlarını aşamaz.</span>
      </span>
      <span className={`mgr__state tone-${tone}`}>{MANAGER_STATE_TR[m.state]}</span>
      <span className="mgr__now">
        {m.doing ? (
          <>
            <span className="mgr__k">Şu an</span> {m.doing}
            {m.since ? <span className="muted mono"> · {duration(now - Date.parse(m.since))}</span> : null}
          </>
        ) : (
          <>
            <span className="mgr__k">Şu an</span> <span className="muted">Karar noktası yok — ekibi izliyor</span>
          </>
        )}
      </span>
      <span className="mgr__last">
        <span className="mgr__k">Son karar</span>{" "}
        {m.lastDecision ? (
          <>
            <span className={`mgr__verdict tone-${m.lastDecision.tone}`}>{m.lastDecision.text}</span> <span className="muted mono">{clock(m.lastDecision.at)}</span>
          </>
        ) : (
          <span className="muted">henüz yok</span>
        )}
        <span className="muted"> · bu oturumda {m.decisions} karar</span>
      </span>
    </button>
  );
}

/** Worker pools per provider: every instance on its own row, with the pool's counts. */
export function WorkerPools({ team, onSelect, now }: { team: TeamView; onSelect: (id: string) => void; now: number }) {
  const t = team.totals;
  return (
    <section className="team" aria-label="Worker ekibi">
      <header className="team__head">
        <h2 className="ops__heading">Ekip · {t.workers} worker</h2>
        <dl className="team__totals">
          <Total k="aktif" v={t.active} tone="work" />
          <Total k="boş" v={t.idle} />
          <Total k="cooldown" v={t.cooldown} tone={t.cooldown ? "warn" : undefined} />
          <Total k="blocked" v={t.blocked} tone={t.blocked ? "error" : undefined} />
          <Total k="bekleyen" v={t.waiting} tone={t.waiting ? "warn" : undefined} title="Governor'ın beklettiği hazır görevler" />
        </dl>
      </header>
      {PROVIDERS.map((p) => (
        <Pool key={p} pool={team.pools[p]} workers={team.workers.filter((w) => w.provider === p)} onSelect={onSelect} now={now} />
      ))}
    </section>
  );
}

function Total({ k, v, tone, title }: { k: string; v: number; tone?: "work" | "warn" | "error"; title?: string }) {
  return (
    <div className={`total${tone && v ? ` tone-${tone}` : ""}`} title={title}>
      <dd>{v}</dd>
      <dt>{k}</dt>
    </div>
  );
}

function Pool({ pool, workers, onSelect, now }: { pool: PoolView; workers: WorkerView[]; onSelect: (id: string) => void; now: number }) {
  const p: ProviderId = pool.provider;
  const parts = [pool.active ? `${pool.active} aktif` : null, pool.idle ? `${pool.idle} boş` : null, pool.cooldown ? `${pool.cooldown} cooldown` : null, pool.blocked ? `${pool.blocked} blocked` : null, pool.waiting ? `${pool.waiting} bekleyen` : null].filter(Boolean);
  return (
    <div className={`pool pool--${p}`}>
      <div className="pool__head">
        <span className="pool__name">{p.toUpperCase()}</span>
        <span className="pool__title">{PROVIDER_TITLES[p]}</span>
        <span className="pool__cap mono" title="Governor'ın eşzamanlı worker sınırı (config › governor.workers)">
          {pool.cap != null ? `sınır ${pool.cap}` : "sınır —"}
        </span>
        <span className="pool__sum">{parts.join(" · ")}</span>
      </div>
      <ol className="inst">
        {workers.map((w) => (
          <li key={w.id}>
            <Instance w={w} onSelect={onSelect} now={now} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function Instance({ w, onSelect, now }: { w: WorkerView; onSelect: (id: string) => void; now: number }) {
  const tone = w.state === "BLOCKED" ? "error" : w.state === "COOLDOWN" ? "warn" : w.state === "IDLE" ? "neutral" : w.activity === "WAITING" ? "neutral" : "work";
  return (
    <button type="button" className={`inst__row inst__row--${w.state.toLowerCase()}`} onClick={() => onSelect(w.id)} aria-label={`${w.id} ayrıntıları`}>
      <span className="inst__id mono">{w.id}</span>
      <span className={`inst__state tone-${tone}`}>
        <span className="dot" aria-hidden="true" />
        {w.state === "ACTIVE" ? ACTIVITY_TR[w.activity] : WORKER_STATE_TR[w.state].toUpperCase()}
        {w.takeover ? <em className="takeover">TAKEOVER</em> : null}
      </span>
      <span className="inst__task">
        {w.task ? (
          <>
            <span className="mono">{w.task}</span>
            {w.title ? <span className="inst__title"> {w.title}</span> : null}
          </>
        ) : (
          <span className="muted">{w.note ?? "iş yok"}</span>
        )}
      </span>
      <span className="inst__meta mono muted">
        {[w.task && w.note ? w.note : null, w.depth, w.slot, w.since ? duration(now - Date.parse(w.since)) : null].filter(Boolean).join(" · ")}
      </span>
    </button>
  );
}
