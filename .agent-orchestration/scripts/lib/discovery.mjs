// Next-slice discovery for the continuous supervisor.
//
//   evidence (git, at the integration tip) → proposer (planner role: Gemini first) → MECHANICAL validation
//   → Lead Engineer (Claude): ACCEPT | REVISE | BLOCK → (supervisor) derived authorization
//
// Models only PROPOSE and REVIEW. The deterministic rules here decide what is admissible: the slice id is computed (never
// chosen by a model), the wave must be the active one (or a verified canonical transition), every roadmap quote must exist
// verbatim in the canonical wave section, source docs must exist, the size stays inside the human standing policy, and any
// production / credential / external-certification need is a hard blocker.
import { git } from "./proc.mjs";
import { runRole } from "./dispatch.mjs";
import { buildPrompt, clip } from "./roles.mjs";
import { readJson } from "./store.mjs";
import { minutes } from "./config.mjs";
import { fileTreeFor, limitsOf } from "./context.mjs";
import { dirs } from "./paths.mjs";
import path from "node:path";

const schemaOf = (name) => {
  const v = readJson(path.join(dirs.schemas, "verdict.schema.json"));
  return { ...v, ...v.definitions[name], definitions: v.definitions };
};

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Commit evidence of one wave at `ref`: every commit whose subject names W<wave>-<letter>, grouped by slice. */
export function gatherEvidence(cfg, ref, wave, { bodyChars = 2200, maxFiles = 40 } = {}) {
  const out = git(cfg.repo, ["log", ref, "--format=%H%x1f%s%x1f%b%x1e", "-n", "4000"]).stdout;
  const slices = new Map();
  const re = new RegExp(`\\bW${wave}-([A-Z])\\b`, "g");
  for (const rec of out.split("\x1e")) {
    const [hash, subject, body] = rec.replace(/^\s+/, "").split("\x1f");
    if (!hash || !subject) continue;
    for (const m of subject.matchAll(re)) {
      const id = `W${wave}-${m[1]}`;
      const s = slices.get(id) ?? { slice: id, commits: [] };
      // a subject may name its slice more than once ("W4-H … [W4-H-T01]"): one evidence entry per commit
      if (!s.commits.some((c) => c.hash === hash.slice(0, 10))) s.commits.push({ hash: hash.slice(0, 10), subject: subject.slice(0, 200), body: (body ?? "").trim(), files: null });
      slices.set(id, s);
    }
  }
  for (const s of slices.values()) {
    for (const c of s.commits) {
      const files = git(cfg.repo, ["show", "--name-only", "--format=", c.hash]).stdout.split("\n").filter(Boolean);
      c.files = files.slice(0, maxFiles);
      c.moreFiles = Math.max(0, files.length - maxFiles);
      c.body = clip(c.body, bodyChars, "commit body");
    }
    s.commits.reverse(); // oldest first, as the slice evolved
  }
  return [...slices.values()].sort((a, b) => a.slice.localeCompare(b.slice));
}

export function renderEvidence(evidence) {
  if (!evidence.length) return "(no slice of this wave is implemented yet)";
  return evidence
    .map((s) => [`### ${s.slice}`, ...s.commits.map((c) => `- ${c.hash} ${c.subject}\n  files: ${c.files.join(", ")}${c.moreFiles ? ` (+${c.moreFiles} more)` : ""}\n${c.body ? c.body.split("\n").map((l) => `  > ${l}`).join("\n") : ""}`)].join("\n"))
    .join("\n\n");
}

/**
 * The ONLY id the next slice may have: the letter after the highest one seen in commit evidence or in an existing
 * authorization of this wave. A model can never pick or reuse an id.
 */
export function expectedNextSliceId(wave, evidence, authorizations = []) {
  const used = new Set([...evidence.map((s) => s.slice), ...authorizations.filter((a) => a.wave === wave).map((a) => a.slice)]);
  let max = -1;
  for (const id of used) {
    const m = id.match(new RegExp(`^W${wave}-([A-Z])$`));
    if (m) max = Math.max(max, LETTERS.indexOf(m[1]));
  }
  return max + 1 < LETTERS.length ? `W${wave}-${LETTERS[max + 1]}` : null;
}

const flat = (s) => String(s ?? "").replace(/[`*_]/g, "").replace(/\s+/g, " ").trim();

/**
 * Production / credential / external actions are hard blockers. Only POSITIVE requests count: a mention inside an
 * exclusion ("no production deploy", "without touching the production database", "excluded: …") is fine.
 */
const HARD_PATTERNS = [
  { category: "production-action", re: /\b(deploy(?:ing|s|ed)?\b[^.;\n]{0,60}?\b(?:to|in|into|on) (?:the )?production|release[sd]?\b[^.;\n]{0,40}?\bto production|production deploy(?:ment)?s?|production (?:cutover|traffic|authority transfer)|TARGET_AUTHORITY transition|legacy writer fencing in production)\b/i },
  { category: "production-action", re: /\b(production (?:database|db)|prod(?:uction)? (?:postgres|supabase))\b/i },
  { category: "production-credential", re: /\b(production (?:credential|secret|api key|service[- ]role)s?|real (?:supabase|provider) (?:credential|secret|key)s?)\b/i },
  { category: "security", re: /\b(push(?:ing)? to (?:main|master|origin)|force[- ]push|git reset --hard)\b/i },
  { category: "external-certification", re: /\b(EXTERNAL_CERTIFIED|external certification|hosted CI evidence)\b/i },
];
const NEGATION = /\b(no|not|never|without|excluded?|exclude[sd]?|out of scope|must not|does not|do not|nor|forbidden|deferred|deferring)\b[^.;\n]{0,60}$/i;

export function hardBlockScan(texts) {
  for (const raw of texts) {
    const text = String(raw ?? "");
    for (const p of HARD_PATTERNS) {
      for (const m of text.matchAll(new RegExp(p.re.source, "gi"))) {
        const before = text.slice(Math.max(0, m.index - 90), m.index);
        if (NEGATION.test(before)) continue;
        return { category: p.category, reason: `the slice asks for "${m[0]}" — not allowed in continuous mode (needs a human)`, match: m[0] };
      }
    }
  }
  return null;
}

/**
 * Deterministic admissibility of a proposer verdict. Returns { problems: string[], hardBlock: {category,reason}|null }.
 * `problems` → the proposer gets them as a revision request; `hardBlock` → the supervisor stops.
 */
export function validateProposal(cfg, { proposal, wave, expectedId, sectionText, ref, policy }) {
  const problems = [];
  if (proposal.verdict === "BLOCK") {
    if (!proposal.blocker?.reason) problems.push("a BLOCK verdict needs blocker.reason");
    return { problems, hardBlock: null };
  }
  if (proposal.verdict === "WAVE_COMPLETE") {
    const open = (proposal.coverage ?? []).filter((c) => c.status !== "COMPLETE");
    if (!proposal.coverage?.length) problems.push("WAVE_COMPLETE needs a coverage list with evidence for every requirement");
    if (open.length) problems.push(`WAVE_COMPLETE contradicts its own coverage: ${open.length} requirement(s) not COMPLETE (${open.slice(0, 3).map((c) => c.requirement).join("; ")})`);
    return { problems, hardBlock: null };
  }
  const s = proposal.slice;
  if (!s) return { problems: ["PROPOSE needs a slice"], hardBlock: null };
  if (!expectedId) problems.push(`no slice id is left for wave ${wave}`);
  else if (s.id !== expectedId) problems.push(`slice id must be ${expectedId} (computed from the commit evidence), got ${s.id}`);
  if (s.wave !== wave) problems.push(`slice wave must be ${wave}, got ${s.wave} (waves are never skipped)`);
  if (!(s.maxTasks >= 1 && s.maxTasks <= policy.maxTasksPerSlice)) problems.push(`maxTasks must be 1..${policy.maxTasksPerSlice} (standing policy), got ${s.maxTasks}`);
  const scope = String(s.scope ?? "");
  if (scope.length < 40 || scope.length > 1200) problems.push(`scope must be 40..1200 characters (got ${scope.length})`);
  if (!s.acceptanceCriteria?.length) problems.push("acceptanceCriteria must not be empty");
  const section = flat(sectionText);
  const quotes = (s.roadmapEvidence ?? []).map((q) => flat(q));
  if (!quotes.length) problems.push("roadmapEvidence must quote the wave section");
  for (const q of quotes) {
    if (q.length < 20) problems.push(`roadmap quote too short to be evidence: "${q}"`);
    else if (!section.includes(q)) problems.push(`unsupported slice: roadmap quote not found verbatim in the canonical wave section: "${q.slice(0, 120)}"`);
  }
  const roadmap = cfg.orch.sourceOfTruth.roadmap;
  if (!(s.sourceDocs ?? []).includes(roadmap)) problems.push(`sourceDocs must include ${roadmap}`);
  for (const d of s.sourceDocs ?? []) {
    if (/(^|\/)\.env/i.test(d)) problems.push(`sourceDocs may not reference secrets: ${d}`);
    else if (git(cfg.repo, ["cat-file", "-e", `${ref}:${d}`], { allowFail: true }).code !== 0) problems.push(`sourceDocs entry does not exist at the evidence ref: ${d}`);
  }
  const req = s.requires ?? {};
  const flagged = Object.entries(req).filter(([, v]) => v === true).map(([k]) => k);
  let hardBlock = null;
  if (flagged.length) {
    const cat = req.productionCredential ? "production-credential" : req.productionDeploy || req.productionDatabase ? "production-action" : req.externalCertification ? "external-certification" : req.secret ? "security" : "ambiguous-spec";
    hardBlock = { category: cat, reason: `the proposed slice declares it requires: ${flagged.join(", ")}` };
  }
  hardBlock ??= hardBlockScan([s.title, s.scope, ...(s.acceptanceCriteria ?? [])]);
  return { problems, hardBlock };
}

function authorityText(session, policy) {
  return session
    ? `Continuous session ${session.sessionId}, granted by ${session.grantedBy} at ${session.grantedAt} ("${session.grantText}"). Standing policy: ≤ ${policy.maxTasksPerSlice} tasks per slice; local, non-authoritative work only; no production deploy / database / credentials; no push.`
    : `DRY RUN — nothing will be authorized. Standing policy: ≤ ${policy.maxTasksPerSlice} tasks per slice; local, non-authoritative work only.`;
}

export async function proposeSlice(cfg, { wave, sectionText, evidence, expectedId, ref, session, policy, revision = "", slot, logDir, signal, plannerOrder = null }) {
  const lim = limitsOf(cfg);
  return runRole(cfg, "planner", {
    cwd: slot,
    ...(plannerOrder ? { order: plannerOrder } : {}),
    prompt: (provider) =>
      buildPrompt("slice-discovery", {
        toolPolicy:
          provider === "gemini"
            ? "## Tool policy\nYou MUST NOT call any tool, command, shell, browser, resource, subagent or file operation. The supplied wave text, evidence and repository map are your complete input. Produce the requested AO_RESULT directly."
            : "## Tool policy\nYou may use read-only file tools only to verify a specific claim. Never modify files or run broad repository scans.",
        authority: authorityText(session, policy),
        waveText: clip(sectionText, lim.plannerWaveChars ?? 40_000, "wave section"),
        evidence: clip(renderEvidence(evidence), 60_000, "evidence"),
        repoMap: fileTreeFor(cfg, ref, `${sectionText}\n${renderEvidence(evidence)}`, lim.treeChars),
        revision: revision ? `## Revision requested (fix exactly these points)\n${revision}` : "",
        expectedId: expectedId ?? "(none left)",
        wave,
        maxTasks: policy.maxTasksPerSlice,
      }),
    timeoutMs: minutes(cfg.orch.timeouts.plannerMinutes),
    logDir,
    tag: { discovery: expectedId ?? `w${wave}` },
    resultSchema: schemaOf("sliceProposal"),
    requireResult: true,
    signal,
  });
}

export async function leadReviewSlice(cfg, { wave, sectionText, evidence, proposal, mechanical, session, policy, slot, logDir, signal }) {
  const lim = limitsOf(cfg);
  return runRole(cfg, "lead", {
    cwd: slot,
    prompt: buildPrompt("lead-slice", {
      authority: authorityText(session, policy),
      waveText: clip(sectionText, lim.leadSpecChars ?? 30_000, "wave section"),
      evidence: clip(renderEvidence(evidence), 50_000, "evidence"),
      mechanical: mechanical.length ? mechanical.map((p) => `- ${p}`).join("\n") : "(clean: id, wave, roadmap quotes, source docs and size verified)",
      proposal: JSON.stringify(proposal, null, 1),
    }),
    timeoutMs: minutes(cfg.orch.timeouts.leadMinutes ?? 20),
    logDir,
    tag: { lead: "slice-review", wave: String(wave) },
    resultSchema: schemaOf("leadSlice"),
    requireResult: true,
    signal,
  });
}
