// Context packing. The goal is the opposite of "send everything": every model call gets only
//   task + acceptance criteria + the RELEVANT part of the wave text + the files it must touch + the diff + earlier findings.
// Deterministic (no model involved), so it is cheap, testable and the same for every provider.
import { git } from "./proc.mjs";
import { matchesAny } from "./glob.mjs";
import { slotRead } from "./slotfs.mjs";

export const DEFAULT_LIMITS = {
  specExcerptChars: 14_000, // implementer / tester
  reviewerSpecChars: 8_000,
  guardianSpecChars: 30_000, // fidelity is the guardian's whole job → largest slice
  leadSpecChars: 20_000,
  docExcerptChars: 12_000,
  contextFileChars: 60_000, // one file shown to a provider that cannot open files itself
  contextTotalChars: 150_000,
  diffChars: 120_000,
  feedbackChars: 8_000,
  treeChars: 40_000,
};

export const limitsOf = (cfg) => ({ ...DEFAULT_LIMITS, ...(cfg.orch.limits ?? {}) });

const clipText = (t, max, label) => (t.length <= max ? t : `${t.slice(0, max)}\n… [${label} truncated: ${t.length - max} more characters]`);

/* -------------------------------------------------------------------- spec / document excerpts ---- */

const STOP = new Set("about after again against before being between could does doing during each from have having into more most other over same should some such than that their them then there these they this those through under until very were what when where which while with would your must shall will also only both each task tasks wave slice files file test tests using used uses make makes made".split(" "));

function keywords(task) {
  const text = `${task.title}\n${(task.acceptanceCriteria ?? []).join("\n")}`;
  const out = new Map();
  for (const m of text.toLowerCase().matchAll(/[a-z][a-z0-9_-]{4,}/g)) if (!STOP.has(m[0])) out.set(m[0], (out.get(m[0]) ?? 0) + 1);
  return [...out.keys()].slice(0, 40);
}

function splitBlocks(text) {
  const raw = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  const blocks = [];
  let carry = "";
  for (const b of raw) {
    if (/^#{1,6}\s[^\n]*$/.test(b.trim())) {
      carry += `${b}\n\n`; // keep a heading attached to the paragraph that follows it
      continue;
    }
    blocks.push(carry + b);
    carry = "";
  }
  if (carry) blocks.push(carry.trimEnd());
  return blocks;
}

/**
 * The part of a long document (wave section, architecture doc) that is relevant to ONE task: blocks that mention the
 * slice id / the task's source references / its keywords score high; the document intro and rule-like sentences get a
 * small bonus. Output keeps the original order and says how much was left out.
 */
export function excerptFor(task, text, max, { extraTerms = [] } = {}) {
  if (!text || text.length <= max) return text ?? "";
  const blocks = splitBlocks(text);
  const kws = [...keywords(task), ...extraTerms.map((x) => x.toLowerCase())];
  const refs = String(task.source?.section ?? "")
    .split(/[;,]/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 4);
  const slice = task.slice ? task.slice.toLowerCase() : null;
  const scored = blocks.map((b, i) => {
    const l = b.toLowerCase();
    let s = 0;
    if (slice && l.includes(slice)) s += 40;
    for (const r of refs) if (l.includes(r)) s += 25;
    for (const k of kws) {
      let c = 0;
      for (let at = l.indexOf(k); at >= 0 && c < 5; at = l.indexOf(k, at + k.length)) c++;
      s += c * 2;
    }
    if (/exit gate|exit criteria|invariant|non-goal|out of scope|must not|never\b/.test(l)) s += 5;
    if (i === 0) s += 1000; // title / intro of the section
    return { i, b: i === 0 ? clipText(b, 1500, "intro") : b, s };
  });
  // Only blocks with real signal (the slice id, a source reference, several keyword hits) are included. Unrelated text never
  // fills the budget; a small amount of the best remaining text is added only when too little relevant text was found, so a
  // model is never handed an empty specification.
  const MIN_SCORE = 5;
  const minFill = Math.min(max, 2500);
  const chosen = new Set();
  let total = 0;
  for (const x of [...scored].sort((a, b) => b.s - a.s || a.i - b.i)) {
    if (x.s < MIN_SCORE && total >= minFill) break;
    if (total + x.b.length + 2 > max) continue;
    chosen.add(x.i);
    total += x.b.length + 2;
  }
  const out = [];
  let prev = -1;
  let omitted = 0;
  for (const x of scored) {
    if (!chosen.has(x.i)) {
      omitted++;
      continue;
    }
    if (omitted) out.push(`[… ${omitted} unrelated block(s) of the document omitted …]`);
    omitted = 0;
    out.push(x.b);
    prev = x.i;
  }
  if (omitted) out.push(`[… ${omitted} unrelated block(s) of the document omitted …]`);
  void prev;
  return out.join("\n\n");
}

export const specFor = (task, waveText, max) => excerptFor(task, waveText, max);

/* -------------------------------------------------------------------- repository tree (planner) ---- */

const treeCache = new Map();
/** every tracked path at a commit of the developer repository (read-only host git; never an agent-writable repo) */
export function treePaths(cfg, sha) {
  if (!treeCache.has(sha)) {
    const out = git(cfg.repo, ["ls-tree", "-r", "--name-only", sha]).stdout;
    const files = out.split("\n").filter(Boolean);
    const dirs = new Set();
    for (const f of files) {
      const parts = f.split("/");
      for (let k = 1; k < parts.length; k++) dirs.add(parts.slice(0, k).join("/"));
    }
    treeCache.set(sha, { files, fileSet: new Set(files), dirs });
  }
  return treeCache.get(sha);
}

/** A bounded map of the repository for a model that cannot browse it: overview + the directories the wave text talks about. */
export function fileTreeFor(cfg, sha, hintText, max) {
  const { files, dirs } = treePaths(cfg, sha);
  const counts = new Map();
  for (const f of files) {
    const p = f.split("/");
    const key = p.length > 2 ? p.slice(0, 2).join("/") : p.length > 1 ? p[0] : "(root)";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const overview = [...counts].sort((a, b) => a[0].localeCompare(b[0])).slice(0, 120).map(([k, n]) => `${k}/  (${n} files)`);
  const hinted = new Set();
  for (const m of String(hintText).matchAll(/(?:^|[\s`"'(\[])((?:[A-Za-z0-9_.@-]+\/)+)/g)) {
    const d = m[1].replace(/\/$/, "");
    if (dirs.has(d)) hinted.add(d);
  }
  const sections = [];
  for (const d of [...hinted].slice(0, 14)) {
    const inside = files.filter((f) => f.startsWith(`${d}/`));
    const shown = inside.slice(0, 150);
    sections.push(`### ${d}/\n${shown.join("\n")}${inside.length > shown.length ? `\n… (+${inside.length - shown.length} more)` : ""}`);
  }
  return clipText(`## Repository overview (tracked files per directory)\n${overview.join("\n")}\n\n## Directories mentioned by the specification\n${sections.join("\n\n") || "(none recognised)"}`, max, "repository tree");
}

/**
 * Plan lint helper: does an `allowedFiles` glob point somewhere real? A pattern is fine when it matches an existing file,
 * or when its static directory exists (new file in an existing directory), or when at most `maxNewLevels` directory levels
 * are new below an existing ancestor. Anything else is almost certainly an invented path.
 */
export function globPlausible(cfg, sha, glob, { maxNewLevels = 2 } = {}) {
  const { files, dirs } = treePaths(cfg, sha);
  if (!/[*?{]/.test(glob)) {
    if (files.includes(glob)) return true;
  } else if (files.some((f) => matchesAny([glob], f))) return true;
  const i = glob.search(/[*?{[]/);
  const staticPart = (i === -1 ? glob : glob.slice(0, i)).replace(/\\/g, "/");
  const dir = staticPart.includes("/") ? staticPart.slice(0, staticPart.lastIndexOf("/")) : "";
  if (dir === "") return true; // repository root
  const segs = dir.split("/");
  let existing = 0;
  for (let k = segs.length; k > 0; k--) {
    if (dirs.has(segs.slice(0, k).join("/"))) {
      existing = k;
      break;
    }
  }
  return existing > 0 && segs.length - existing <= maxNewLevels;
}

/* -------------------------------------------------------------------- files for patch-mode providers ---- */

/**
 * File contents for a provider that cannot open files (patch mode). Files the task may EDIT come first and must fit; if
 * one does not, `tooLarge` lists it and the router sends the task to a tool-using provider instead.
 * @returns {{text:string, files:string[], tooLarge:string[], chars:number}}
 */
export function buildFileContext(cfg, slot, task, { filter = null, extraExamples = true } = {}) {
  const lim = limitsOf(cfg);
  const tracked = git(slot, ["ls-files"]).stdout.split("\n").filter(Boolean);
  const editable = tracked.filter((p) => matchesAny(task.allowedFiles, p) && (!filter || filter(p)));
  const hints = (task.contextFiles ?? []).filter((p) => tracked.includes(p) && !editable.includes(p));
  const parts = [];
  const shown = [];
  const tooLarge = [];
  let total = 0;
  const add = (p, isEdit) => {
    const buf = slotRead(slot, p);
    if (!buf) return;
    let text = buf.toString("utf8");
    if (text.includes("\0")) return;
    if (text.length > lim.contextFileChars) {
      if (isEdit) {
        tooLarge.push(`${p} (${text.length} chars > ${lim.contextFileChars})`);
        return;
      }
      text = clipText(text, lim.contextFileChars, p);
    }
    if (total + text.length > lim.contextTotalChars) {
      if (isEdit) tooLarge.push(`${p} (context budget ${lim.contextTotalChars} exhausted)`);
      return;
    }
    total += text.length;
    shown.push(p);
    parts.push(`### ${p}${isEdit ? "  (you may edit this file)" : "  (read-only context)"}\n\`\`\`\n${text}\n\`\`\``);
  };
  for (const p of editable) add(p, true);
  for (const p of hints) add(p, false);

  // names of what already sits next to the files the task will create, plus one neighbouring test as a style example
  const dirsSeen = new Set();
  const listing = [];
  for (const g of task.allowedFiles) {
    const i = g.search(/[*?{[]/);
    const stat = (i === -1 ? g : g.slice(0, i)).replace(/\\/g, "/");
    const dir = stat.includes("/") ? stat.slice(0, stat.lastIndexOf("/")) : "";
    if (dirsSeen.has(dir)) continue;
    dirsSeen.add(dir);
    const names = tracked.filter((p) => (dir ? p.startsWith(`${dir}/`) : true) && !p.slice(dir ? dir.length + 1 : 0).includes("/")).slice(0, 40);
    if (names.length) listing.push(`${dir || "."}/: ${names.map((n) => n.split("/").pop()).join(", ")}`);
    if (extraExamples && filter && !editable.length) {
      const ex = tracked.find((p) => (dir ? p.startsWith(`${dir}/`) : true) && filter(p));
      if (ex && !shown.includes(ex)) add(ex, false);
    }
  }
  if (listing.length) parts.push(`### Directory listing (existing files next to the ones you may create)\n${listing.join("\n")}`);
  return { text: parts.join("\n\n") || "(no existing file matches the allowed files — every file you need is new)", files: shown, tooLarge, chars: total };
}

export { clipText };
