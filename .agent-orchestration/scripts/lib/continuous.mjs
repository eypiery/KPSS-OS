// Continuous-session authorization: the ONLY way unattended slice-to-slice work is allowed.
//
//   human says "devam et"  →  `agents:continue` (CLI, outside any agent/supervisor process)  →  grantSession()
//                                                                                              ↓
//   supervisor (never grants)  →  deriveAuthorization()  — only while that human grant is active, bounded by the
//                                  HUMAN-OWNED standing policy in config/authorization.json › continuous
//
// Everything is durable under state/continuous/ (git-ignored runtime state):
//   session.json        the current session (one at a time)
//   sessions.jsonl      append-only ledger of every human grant (the lineage root of every derived authorization)
//   authorizations.json derived slice authorizations, each pointing at its parent human session
//   history.jsonl       supervisor iteration history (audit trail)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { dirs } from "./paths.mjs";
import { appendJsonl, ensureDir, nowIso, readJson, writeJsonAtomic } from "./store.mjs";

const cdir = () => ensureDir(path.join(dirs.state, "continuous"));
const sessionFile = () => path.join(cdir(), "session.json");
const ledgerFile = () => path.join(cdir(), "sessions.jsonl");
const derivedFile = () => path.join(cdir(), "authorizations.json");
export const historyFile = () => path.join(cdir(), "history.jsonl");

/** The literal user commands that open / resume a session (normalised: lower-case, trimmed, Turkish i folded). */
export const GRANT_PHRASES = ["devam et", "continue"];
const norm = (s) => String(s ?? "").toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();

/** The human-owned standing policy. Missing or disabled = continuous mode is impossible. */
export function continuousPolicy(cfg) {
  const p = cfg.auth?.continuous ?? null;
  return p && p.enabled === true ? p : null;
}

/**
 * The standing policy as the owner has it NOW: re-read from authorization.json on disk (a running supervisor must honour
 * `continuous.enabled=false` at its next safe point, not only at process start). An unreadable file counts as disabled.
 */
export function policyNow(cfg) {
  if (!cfg.authFile) return continuousPolicy(cfg);
  return continuousPolicy({ auth: readJson(cfg.authFile, null) ?? {} });
}

/**
 * Processes that must never be able to open a session: the supervisor itself and anything the orchestrator starts for an
 * agent (agentEnv() marks those with AO_AGENT_PROCESS). Agents in the sandbox container cannot reach the host CLI at all.
 */
export function grantRefusal(env = process.env) {
  if (env.AO_SUPERVISOR === "1") return "the supervisor process cannot grant its own authorization";
  if (env.AO_AGENT_PROCESS === "1") return "an agent process cannot grant authorization";
  return null;
}

export const readSession = () => readJson(sessionFile(), null);
export const sessionLedger = () => {
  const f = ledgerFile();
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
};

/**
 * Open (or resume) a continuous session on the HUMAN's explicit command. Called only from the `agents:continue` CLI handler.
 * A new grant always creates a new sessionId (the previous one is superseded); completed-slice history carries over.
 */
export function grantSession(cfg, { grantText, grantedBy = "project-owner", channel = "cli", env = process.env } = {}) {
  const refusal = grantRefusal(env);
  if (refusal) throw new Error(`continuous authorization refused: ${refusal}`);
  const policy = continuousPolicy(cfg);
  if (!policy) throw new Error("continuous authorization refused: config/authorization.json › continuous.enabled is not true (human-owned standing policy)");
  if (!GRANT_PHRASES.includes(norm(grantText))) throw new Error(`continuous authorization refused: the grant must be the owner's literal command (${GRANT_PHRASES.map((p) => `"${p}"`).join(" / ")}), got "${String(grantText ?? "").slice(0, 40)}"`);
  if (policy.grantedBy && grantedBy !== policy.grantedBy) throw new Error(`continuous authorization refused: only "${policy.grantedBy}" may grant (got "${grantedBy}")`);
  const prev = readSession();
  const session = {
    sessionId: `cs-${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${crypto.randomBytes(3).toString("hex")}`,
    grantedBy,
    grantedAt: nowIso(),
    grantText: norm(grantText),
    channel,
    enabled: true,
    status: "RUNNING",
    startedAt: nowIso(),
    stoppedAt: null,
    stopRequested: false,
    scope: `continuous development of the canonical roadmap from the active wave onwards, bounded by config/authorization.json › continuous (≤ ${policy.maxSlicesPerSession} slices, ≤ ${policy.maxTasksPerSlice} tasks each, wave transitions ${policy.allowWaveTransition ? `≤ ${policy.maxWaveTransitionsPerSession ?? 1}` : "not allowed"}); local commits on the integration branch only`,
    policySnapshot: policy,
    currentWave: prev?.currentWave ?? null,
    lastCompletedSlice: prev?.lastCompletedSlice ?? null,
    completedSlices: [],
    completedSlicesAllTime: [...new Set([...(prev?.completedSlicesAllTime ?? []), ...(prev?.completedSlices ?? [])])],
    waveTransitions: [],
    lastHeartbeat: null,
    lastSafePoint: null,
    phase: "IDLE",
    iterations: 0,
    blocker: null,
    roadmapSha256: prev?.roadmapSha256 ?? null,
    previousSessionId: prev?.sessionId ?? null,
  };
  if (prev && prev.enabled) appendJsonl(ledgerFile(), { type: "superseded", sessionId: prev.sessionId, at: nowIso(), by: session.sessionId });
  appendJsonl(ledgerFile(), { type: "grant", sessionId: session.sessionId, grantedBy, grantedAt: session.grantedAt, grantText: session.grantText, channel, policy });
  writeJsonAtomic(sessionFile(), session);
  recordHistory({ type: "session.granted", sessionId: session.sessionId, previousSessionId: session.previousSessionId });
  return session;
}

export function updateSession(patch) {
  const s = readSession();
  if (!s) throw new Error("no continuous session");
  const next = { ...s, ...patch };
  writeJsonAtomic(sessionFile(), next);
  return next;
}

/** True when the human asked the session to stop ("dur"). */
export function stopRequested() {
  const s = readSession();
  return !!s?.stopRequested;
}

/** "dur": mark the session for a graceful stop (the supervisor pauses at its next safe point). */
export function requestSessionStop(reason = "stop requested by the owner") {
  const s = readSession();
  if (!s) return null;
  return updateSession({ stopRequested: true, stopReason: reason, stopRequestedAt: nowIso() });
}

export function pauseSession(reason) {
  recordHistory({ type: "session.paused", reason });
  return updateSession({ enabled: false, status: "PAUSED", stoppedAt: nowIso(), pauseReason: reason, phase: "IDLE" });
}

export function blockSession(blocker) {
  recordHistory({ type: "session.blocked", blocker });
  return updateSession({ enabled: false, status: "BLOCKED", stoppedAt: nowIso(), blocker: { ...blocker, at: nowIso() }, phase: "IDLE" });
}

/** The session is active only while a HUMAN grant is enabled and not stopping. */
export function activeSession() {
  const s = readSession();
  if (!s || !s.enabled || s.status !== "RUNNING") return null;
  if (!sessionLedger().some((e) => e.type === "grant" && e.sessionId === s.sessionId)) return null; // not born from a human grant
  return s;
}

export function recordHistory(event) {
  appendJsonl(historyFile(), { at: nowIso(), sessionId: readSession()?.sessionId ?? null, ...event });
}

export const derivedAuthorizations = () => readJson(derivedFile(), { entries: [] }).entries;

/**
 * Record a supervisor-derived slice authorization. Refused unless a human-granted session is active and the entry stays
 * inside the standing policy. The entry carries its full lineage (audit trail).
 */
export function deriveAuthorization(cfg, entry) {
  const session = activeSession();
  if (!session) throw new Error("no active human-granted continuous session: a slice cannot be authorized automatically");
  const policy = continuousPolicy(cfg);
  if (!policy || !policyNow(cfg)) throw new Error("continuous policy disabled by the owner (authorization.json › continuous.enabled)");
  if (!Number.isInteger(entry.wave) || !/^W\d+-[A-Z]$/.test(entry.slice ?? "")) throw new Error(`invalid derived slice id ${entry.slice}`);
  if (!(entry.maxTasks >= 1 && entry.maxTasks <= policy.maxTasksPerSlice)) throw new Error(`maxTasks ${entry.maxTasks} outside the standing policy (1..${policy.maxTasksPerSlice})`);
  if (entry.leadVerdict?.verdict !== "ACCEPT") throw new Error("a derived authorization needs the Lead Engineer's ACCEPT");
  const all = derivedAuthorizations();
  if (all.some((a) => a.wave === entry.wave && a.slice === entry.slice)) throw new Error(`${entry.slice} is already authorized (duplicate slice)`);
  if ((cfg.auth.authorized ?? []).some((a) => a.wave === entry.wave && a.slice === entry.slice)) throw new Error(`${entry.slice} is already authorized by the owner`);
  const rec = {
    wave: entry.wave,
    slice: entry.slice,
    scope: entry.scope,
    approvedBy: `continuous-session:${session.sessionId}`,
    approvedAt: nowIso(),
    maxTasks: entry.maxTasks,
    sourceDocs: entry.sourceDocs,
    parentContinuousSessionId: session.sessionId,
    grantedBy: session.grantedBy,
    derivedBy: entry.derivedBy,
    leadVerdict: entry.leadVerdict,
    roadmapEvidence: entry.roadmapEvidence,
    acceptanceCriteria: entry.acceptanceCriteria,
    excluded: entry.excluded ?? [],
    title: entry.title,
    roadmapSha256: entry.roadmapSha256,
    evidenceRef: entry.evidenceRef,
    waveTransition: entry.waveTransition ?? null,
    createdAt: nowIso(),
  };
  writeJsonAtomic(derivedFile(), { entries: [...all, rec] });
  recordHistory({ type: "slice.authorized", slice: rec.slice, wave: rec.wave, parentContinuousSessionId: rec.parentContinuousSessionId });
  return rec;
}

/**
 * Derived authorizations are usable only while a human-granted session is active, and only if their parent session is in
 * the human grant ledger. (Approved, already-queued tasks keep running under a resumed session; a paused/blocked session
 * authorizes nothing new.)
 */
export function validDerivedAuthorizations() {
  if (!activeSession()) return [];
  const grants = new Set(sessionLedger().filter((e) => e.type === "grant").map((e) => e.sessionId));
  return derivedAuthorizations().filter((a) => grants.has(a.parentContinuousSessionId));
}

const SUP_LOCK = () => path.join(ensureDir(dirs.locks), "supervisor.lock");
export const supervisorLockFile = SUP_LOCK;

/** The live supervisor (fresh lease), if any. */
export function liveSupervisor() {
  const cur = readJson(SUP_LOCK(), null);
  return cur && Date.parse(cur.expiresAt) > Date.now() ? cur : null;
}
