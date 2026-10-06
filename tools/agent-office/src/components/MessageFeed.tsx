import { useMemo, useState } from "react";
import type { OfficeEvent } from "../../shared/events";
import type { Snapshot } from "../../shared/snapshot";
import { deriveMessages, type ActorRef, type MessageKind, type TeamMessage } from "../../shared/team";
import { clock } from "../lib/format";

const KIND_TR: Record<MessageKind, string> = {
  ASSIGN: "görev",
  RESULT: "sonuç",
  HANDOFF: "handoff",
  ESCALATION: "escalation",
  DECISION: "karar",
  WAIT: "bekletme",
  COOLDOWN: "cooldown",
  BLOCK: "block",
  RETRY: "retry",
  COMMIT: "commit",
};

/** Kinds that carry the conversation the owner asked to read: who gave whom what, who answered, what was escalated. */
const KEY_KINDS = new Set<MessageKind>(["ASSIGN", "HANDOFF", "ESCALATION", "DECISION", "WAIT", "BLOCK"]);

/**
 * The team's conversation: real task messages and one-line results/handoff summaries the orchestrator recorded.
 * Nothing here is a model's reasoning — every line is built from event fields and task titles.
 */
export function MessageFeed({ snapshot, events, onSelect, className = "" }: { snapshot: Snapshot; events: OfficeEvent[]; onSelect: (id: string) => void; className?: string }) {
  const [onlyKey, setOnlyKey] = useState(false);
  const all = useMemo(() => deriveMessages(snapshot, events), [snapshot, events]);
  const rows = onlyKey ? all.filter((m) => KEY_KINDS.has(m.kind)) : all;
  return (
    <section className={`msgs ${className}`} aria-label="Ekip yazışması">
      <div className="msgs__bar">
        <h2 className="stream__title">Ekip yazışması</h2>
        <span className="msgs__hint muted">kim kime ne verdi · kim ne cevap verdi</span>
        <button type="button" className={`filter${onlyKey ? " is-on" : ""}`} aria-pressed={onlyKey} onClick={() => setOnlyKey(!onlyKey)}>
          YALNIZ GÖREV · HANDOFF · KARAR
        </button>
      </div>
      <ol className="msgs__list" aria-live="polite" aria-relevant="additions">
        {rows.length ? rows.map((m) => <Message key={m.id} m={m} onSelect={onSelect} />) : <li className="msg msg--empty muted">Henüz yazışma yok — ilk görev ataması burada görünür.</li>}
      </ol>
    </section>
  );
}

function Message({ m, onSelect }: { m: TeamMessage; onSelect: (id: string) => void }) {
  return (
    <li className={`msg msg--${m.kind.toLowerCase()} tone-${m.tone}${m.dryRun ? " msg--dry" : ""}`}>
      <time className="msg__time mono" dateTime={m.at}>
        {clock(m.at)}
      </time>
      <span className="msg__route">
        <Who a={m.from} onSelect={onSelect} />
        <span className="msg__arrow" aria-label="kime">
          →
        </span>
        <Who a={m.to} onSelect={onSelect} />
      </span>
      <span className="msg__kind">{KIND_TR[m.kind]}</span>
      <span className="msg__text">
        {m.dryRun ? <span className="tag tag--dry">DRY RUN</span> : null}
        {m.text}
        {m.detail ? <span className="msg__detail">{m.detail}</span> : null}
      </span>
    </li>
  );
}

function Who({ a, onSelect }: { a: ActorRef; onSelect: (id: string) => void }) {
  const cls = `who-chip who-chip--${a.kind === "manager" ? "manager" : a.provider ?? a.kind}`;
  if (a.kind === "manager" || a.kind === "worker") {
    return (
      <button type="button" className={cls} onClick={() => onSelect(a.id)}>
        {a.label}
      </button>
    );
  }
  return <span className={cls}>{a.label}</span>;
}
