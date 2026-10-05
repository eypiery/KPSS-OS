// Non-destructive adapter over the project's EXISTING roadmap markdown (source of truth).
// It never rewrites a plan. It reads committed content from the pinned base ref, splits it into
// waves by the roadmap's own headings, extracts the dependency graph from the roadmap's own
// mermaid block (§M7), and derives progress evidence from git history (commit subjects naming
// slices such as "W4-F"). Completion of a wave is NEVER inferred from text — exit gates include
// external/human gates — so "closed" is reported as evidence + inference, and a human override
// exists in config.
import crypto from "node:crypto";
import { git } from "./proc.mjs";

export function readAtRef(repo, ref, file) {
  const r = git(repo, ["show", `${ref}:${file}`], { allowFail: true });
  if (r.code !== 0) throw new Error(`cannot read ${file} at ${ref}: ${r.stderr}`);
  return r.stdout;
}

export const sha256 = (text) => crypto.createHash("sha256").update(text).digest("hex");

export function parseWaves(text, headingPattern) {
  const re = new RegExp(headingPattern);
  const lines = text.split(/\r?\n/);
  const marks = [];
  lines.forEach((line, i) => {
    const m = line.match(re);
    if (m) marks.push({ section: `M${m[1]}`, wave: Number(m[2]), title: m[3].trim(), start: i + 1 });
  });
  // a wave section ends at the next `## ` heading of any kind
  return marks.map((mk) => {
    let end = lines.length;
    for (let i = mk.start; i < lines.length; i++) {
      if (/^## /.test(lines[i])) {
        end = i;
        break;
      }
    }
    const body = lines.slice(mk.start - 1, end).join("\n");
    const exit = lines.slice(mk.start - 1, end).filter((l) => /exit gate|Exit gate|Exit criteria/i.test(l));
    return { ...mk, end, text: body, exitGate: exit.join("\n") };
  });
}

/** Edges from the §M7 mermaid graph. Solid `-->` = hard dependency, dotted `-.->` = soft. */
export function parseDependencies(text) {
  const hard = [];
  const soft = [];
  const re = /\b(W\d+)(?:\["[^"]*"\])?\s*(-->|-\.->)(?:\|"[^"]*"\|)?\s*(W\d+)/g;
  const block = text.split("## M7.")[1]?.split("## M8.")[0] ?? "";
  let m;
  while ((m = re.exec(block))) {
    const edge = { from: Number(m[1].slice(1)), to: Number(m[3].slice(1)) };
    (m[2] === "-->" ? hard : soft).push(edge);
  }
  return { hard, soft };
}

/** Slice evidence from commit subjects: "... W4-F ..." (also W3-E etc.). */
export function sliceEvidence(repo, ref) {
  const out = git(repo, ["log", ref, "--format=%H%x09%cI%x09%s", "-n", "4000"]).stdout;
  const waves = new Map();
  for (const line of out.split("\n")) {
    const [hash, date, ...rest] = line.split("\t");
    const subject = rest.join("\t");
    for (const m of subject.matchAll(/\bW(\d+)-([A-Z])\b/g)) {
      const w = Number(m[1]);
      const rec = waves.get(w) ?? { slices: new Map() };
      if (!rec.slices.has(m[2])) rec.slices.set(m[2], { hash: hash.slice(0, 7), date, subject: subject.slice(0, 110) });
      waves.set(w, rec);
    }
  }
  return waves;
}

export function analyze(cfg, ref) {
  const sot = cfg.orch.sourceOfTruth;
  const text = readAtRef(cfg.repo, ref, sot.roadmap);
  const sections = parseWaves(text, sot.waveHeading);
  const deps = parseDependencies(text);
  const evidence = sliceEvidence(cfg.repo, ref);
  const evidenceWaves = [...evidence.keys()].sort((a, b) => a - b);
  const inferredActive = evidenceWaves.length ? Math.max(...evidenceWaves) : sections[0]?.wave ?? 0;
  const active = sot.activeWaveOverride ?? inferredActive;
  const waves = sections.map((s) => {
    const ev = evidence.get(s.wave);
    const slices = ev ? [...ev.slices.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ slice: `W${s.wave}-${k}`, ...v })) : [];
    const hardPrereqs = deps.hard.filter((e) => e.to === s.wave).map((e) => e.from);
    let state;
    if (s.wave === active) state = "active";
    else if (s.wave < active) state = "closed-for-sequencing (inferred from later-wave work)";
    else state = "not-started";
    return { wave: s.wave, section: s.section, title: s.title, lines: [s.start, s.end], state, slices, hardPrereqs, exitGate: s.exitGate };
  });
  return { roadmapSha256: sha256(text), ref, active, activeInferred: inferredActive, waves, deps, text, sections };
}

export function waveSection(analysis, wave) {
  const s = analysis.sections.find((x) => x.wave === wave);
  if (!s) throw new Error(`wave ${wave} not found in roadmap`);
  return s;
}

/**
 * The canonical successor of `wave`: the next wave section in roadmap order, provided all of its hard prerequisites
 * (§M7 graph) are ≤ `wave`. null when the roadmap has no further wave (or the successor still depends on a later one).
 * Waves are never invented: only sections that exist in the roadmap can be returned.
 */
export function nextCanonicalWave(analysis, wave) {
  const order = analysis.sections.map((s) => s.wave);
  const i = order.indexOf(wave);
  if (i === -1 || i === order.length - 1) return null;
  const next = order[i + 1];
  const w = analysis.waves.find((x) => x.wave === next);
  if (w.hardPrereqs.some((p) => p > wave)) return null;
  return next;
}

/**
 * A continuous supervisor may start the next wave only through a recorded, verified transition: exactly
 * active → nextCanonicalWave(active). Anything else (a skip, a backwards move, an invented wave) is refused.
 */
export function assertWaveTransition(analysis, transition) {
  const { from, to } = transition ?? {};
  if (from !== analysis.active) throw new Error(`wave transition ${from} → ${to} does not start at the active wave ${analysis.active}`);
  const next = nextCanonicalWave(analysis, from);
  if (next === null || to !== next) throw new Error(`wave transition ${from} → ${to} is not the canonical next wave (${next ?? "none"}); skipping is not allowed`);
  if (!transition.verifiedAt || transition.leadVerdict !== "ACCEPT" || transition.gateOk !== true) throw new Error(`wave transition ${from} → ${to} has not been verified (wave gate + Lead Engineer)`);
  return analysis.waves.find((x) => x.wave === to);
}

/** The orchestrator may only work the active wave, and only once its hard prerequisites are closed. */
export function assertWaveRunnable(analysis, wave) {
  if (wave !== analysis.active) {
    throw new Error(`wave ${wave} is not the active wave (active: ${analysis.active}). Waves are strictly sequential; skipping is not allowed.`);
  }
  const w = analysis.waves.find((x) => x.wave === wave);
  const open = w.hardPrereqs.filter((p) => p > wave);
  if (open.length) throw new Error(`wave ${wave} has unmet prerequisites: ${open.join(", ")}`);
  return w;
}
