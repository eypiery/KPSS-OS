// Patch mode: how a provider that has NO access to the slot (Gemini via `agy`, which lives on the host because its
// login is in the Windows Credential Manager) still implements work — it only returns TEXT, and this module
// applies that text to the slot mechanically.
//
//   AO_PATCH_BEGIN
//   FILE src/a.ts                      edit an EXISTING file with exact-match search/replace blocks
//   <<<<<<< SEARCH
//   old text
//   =======
//   new text
//   >>>>>>> REPLACE
//   NEWFILE src/b.ts                   create (or fully rewrite) a file
//   <<<<<<< CONTENT
//   whole file
//   >>>>>>> END
//   DELETE src/old.ts
//   AO_PATCH_END
//
// Why this is safe: the provider never touches the filesystem. Every path is validated (relative, no `..`, no `.git`,
// inside the task's allowedFiles, optionally tests-only), every SEARCH must match exactly once, and the WHOLE patch
// is all-or-nothing: if any block is invalid nothing is written. The scope guard then judges the resulting git diff
// exactly as it does for a tool-using provider.
import { matchesAny } from "./glob.mjs";
import { slotRead, slotRemove, slotWrite } from "./slotfs.mjs";

export const PATCH_BEGIN = "AO_PATCH_BEGIN";
export const PATCH_END = "AO_PATCH_END";

export const PATCH_FORMAT_HELP = `Return your work as ONE patch block, placed BEFORE the final AO_RESULT block:

${PATCH_BEGIN}
FILE path/of/an/existing/file.ts
<<<<<<< SEARCH
exact lines currently in the file (copy them verbatim, enough context to be unique)
=======
the lines that replace them
>>>>>>> REPLACE
NEWFILE path/of/a/new/or/fully/rewritten/file.ts
<<<<<<< CONTENT
the complete file content
>>>>>>> END
DELETE path/of/a/file/to/remove.ts
${PATCH_END}

Rules: paths are repository-relative with forward slashes; every SEARCH text must occur EXACTLY ONCE in the file as it is shown to you (include neighbouring lines to make it unique); several FILE/SEARCH blocks per file are fine; prefer small SEARCH/REPLACE edits over rewriting a file; you may only touch the allowed files; the whole patch is rejected if any block is invalid, so double-check every SEARCH text against the file contents given above.`;

const MARK = { search: "<<<<<<< SEARCH", mid: "=======", replace: ">>>>>>> REPLACE", content: "<<<<<<< CONTENT", end: ">>>>>>> END" };

function lastBlock(text, begin, end) {
  let found = null;
  let from = 0;
  for (;;) {
    const b = text.indexOf(begin, from);
    if (b < 0) break;
    const e = text.indexOf(end, b + begin.length);
    if (e < 0) break;
    found = text.slice(b + begin.length, e);
    from = e + end.length;
  }
  return found;
}

/**
 * @returns {{present:boolean, ok:boolean, ops?:object[], raw?:string, error?:string}}
 */
export function extractPatch(text = "") {
  const body = lastBlock(text, PATCH_BEGIN, PATCH_END);
  if (body === null) return { present: false, ok: false, error: `no ${PATCH_BEGIN} … ${PATCH_END} block in the reply` };
  let lines = body.replace(/\r\n/g, "\n").split("\n");
  // tolerate a code fence wrapped around the block contents (never touch fences inside file content)
  while (lines.length && lines[0].trim() === "") lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
  if (lines.length && /^```[\w-]*$/.test(lines[0].trim())) lines.shift();
  if (lines.length && lines[lines.length - 1].trim() === "```") lines.pop();

  const ops = [];
  const fail = (n, msg) => ({ present: true, ok: false, raw: body, error: `patch line ${n + 1}: ${msg}` });
  let i = 0;
  const readUntil = (stop, startLine) => {
    const out = [];
    while (i < lines.length && lines[i] !== stop) out.push(lines[i++]);
    if (i >= lines.length) return { error: `block starting at line ${startLine + 1} is not terminated by "${stop}"` };
    i++; // consume stop marker
    return { text: out.join("\n") };
  };

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      i++;
      continue;
    }
    let m;
    if ((m = line.match(/^FILE\s+(\S.*?)\s*$/))) {
      const op = { type: "edit", path: m[1], edits: [] };
      i++;
      for (;;) {
        while (i < lines.length && lines[i].trim() === "") i++;
        if (lines[i] !== MARK.search) break;
        const start = i;
        i++;
        const s = readUntil(MARK.mid, start);
        if (s.error) return fail(start, s.error);
        const r = readUntil(MARK.replace, start);
        if (r.error) return fail(start, r.error);
        if (s.text.trim() === "") return fail(start, "empty SEARCH text (it must contain the lines to replace)");
        op.edits.push({ search: s.text, replace: r.text });
      }
      if (!op.edits.length) return fail(i, `FILE ${op.path} has no SEARCH/REPLACE block`);
      ops.push(op);
    } else if ((m = line.match(/^NEWFILE\s+(\S.*?)\s*$/))) {
      i++;
      while (i < lines.length && lines[i].trim() === "") i++;
      if (lines[i] !== MARK.content) return fail(i, `NEWFILE ${m[1]} must be followed by "${MARK.content}"`);
      const start = i;
      i++;
      const c = readUntil(MARK.end, start);
      if (c.error) return fail(start, c.error);
      ops.push({ type: "new", path: m[1], content: c.text });
    } else if ((m = line.match(/^DELETE\s+(\S.*?)\s*$/))) {
      ops.push({ type: "delete", path: m[1] });
      i++;
    } else {
      return fail(i, `unexpected text "${line.slice(0, 60)}" (expected FILE, NEWFILE or DELETE)`);
    }
  }
  if (!ops.length) return { present: true, ok: true, raw: body, ops: [] };
  return { present: true, ok: true, raw: body, ops };
}

export function normalizePath(p) {
  return String(p).trim().replace(/\\/g, "/").replace(/^\.\//, "");
}

/** @returns {string|null} an error message, or null when the path is acceptable */
export function pathProblem(p, { allowed, accept } = {}) {
  if (!p) return "empty path";
  if (p.length > 300) return "path too long";
  if (/[\0]/.test(p)) return "NUL in path";
  if (p.startsWith("/") || /^[A-Za-z]:/.test(p)) return "absolute paths are not allowed";
  const segs = p.split("/");
  if (segs.some((s) => s === ".." || s === "" || s === ".")) return "path traversal / empty segment";
  if (segs.some((s) => s.toLowerCase() === ".git")) return "the .git directory is off limits";
  if (allowed && !matchesAny(allowed, p)) return "path is outside the task's allowedFiles";
  if (accept && !accept(p)) return "path is not permitted for this role";
  return null;
}

function lineWindow(haystack, needle) {
  // whitespace-tolerant fallback: compare line by line ignoring trailing whitespace; returns [start,end) of the unique window
  const h = haystack.split("\n");
  const n = needle.split("\n");
  while (n.length && n[0].trim() === "") n.shift();
  while (n.length && n[n.length - 1].trim() === "") n.pop();
  if (!n.length) return { count: 0 };
  const hits = [];
  for (let s = 0; s + n.length <= h.length; s++) {
    let ok = true;
    for (let k = 0; k < n.length; k++) {
      if (h[s + k].trimEnd() !== n[k].trimEnd()) {
        ok = false;
        break;
      }
    }
    if (ok) hits.push(s);
  }
  return hits.length === 1 ? { count: 1, start: hits[0], end: hits[0] + n.length, lines: h } : { count: hits.length };
}

function applyEdits(original, edits, label) {
  const crlf = original.includes("\r\n") && !/(^|[^\r])\n/.test(original); // pure CRLF file → edit as LF, restore after
  let text = crlf ? original.replace(/\r\n/g, "\n") : original;
  for (const [k, e] of edits.entries()) {
    const tag = `${label}: edit #${k + 1}`;
    const first = text.indexOf(e.search);
    if (first >= 0) {
      if (text.indexOf(e.search, first + 1) >= 0) return { error: `${tag}: the SEARCH text occurs more than once — add neighbouring lines so it is unique` };
      text = text.slice(0, first) + e.replace + text.slice(first + e.search.length);
      continue;
    }
    const w = lineWindow(text, e.search);
    if (w.count === 1) {
      const lines = w.lines.slice(0, w.start).concat(e.replace.split("\n"), w.lines.slice(w.end));
      text = lines.join("\n");
      continue;
    }
    return { error: w.count > 1 ? `${tag}: the SEARCH text (ignoring trailing spaces) occurs ${w.count} times — make it unique` : `${tag}: the SEARCH text was not found in the file — copy the lines verbatim from the file contents you were given` };
  }
  return { text: crlf ? text.replace(/\n/g, "\r\n") : text };
}

/**
 * Apply a parsed patch to a slot (host directory or container path). All-or-nothing.
 * @param opts { allowed?: string[], accept?: (path)=>boolean, maxFiles?: number, maxFileBytes?: number }
 * @returns {{ok:boolean, applied?:{path:string, action:string}[], errors?:string[]}}
 */
export function applyPatch(slot, ops, { allowed, accept, maxFiles = 40, maxFileBytes = 400_000 } = {}) {
  const errors = [];
  const state = new Map(); // path -> { content: string|null, existed: boolean, action }
  const touched = new Set();
  const load = (p) => {
    if (state.has(p)) return state.get(p);
    const buf = slotRead(slot, p);
    const st = buf === null ? { content: null, existed: false } : { content: buf.toString("utf8"), existed: true, binary: buf.includes(0) };
    state.set(p, st);
    return st;
  };

  for (const op of ops) {
    const p = normalizePath(op.path);
    const bad = pathProblem(p, { allowed, accept });
    if (bad) {
      errors.push(`${op.path}: ${bad}`);
      continue;
    }
    touched.add(p);
    const st = load(p);
    if (op.type === "edit") {
      if (!st.existed && st.content === null) {
        errors.push(`${p}: FILE refers to a file that does not exist (use NEWFILE to create it)`);
        continue;
      }
      if (st.binary) {
        errors.push(`${p}: binary file`);
        continue;
      }
      const r = applyEdits(st.content, op.edits, p);
      if (r.error) errors.push(r.error);
      else {
        st.content = r.text;
        st.action = st.action ?? "edit";
      }
    } else if (op.type === "new") {
      if (op.content.length > maxFileBytes) {
        errors.push(`${p}: content larger than ${maxFileBytes} bytes`);
        continue;
      }
      st.content = op.content.endsWith("\n") || op.content === "" ? op.content : op.content + "\n";
      st.action = st.existed ? "rewrite" : "create";
    } else if (op.type === "delete") {
      if (!st.existed && st.content === null) {
        errors.push(`${p}: DELETE refers to a file that does not exist`);
        continue;
      }
      st.content = null;
      st.action = "delete";
    }
  }
  if (touched.size > maxFiles) errors.push(`patch touches ${touched.size} files (max ${maxFiles})`);
  for (const [p, st] of state) if (st.content !== null && st.content.length > maxFileBytes) errors.push(`${p}: result larger than ${maxFileBytes} bytes`);
  if (errors.length) return { ok: false, errors };

  const applied = [];
  for (const [p, st] of state) {
    if (!touched.has(p)) continue;
    if (st.content === null) slotRemove(slot, p);
    else slotWrite(slot, p, Buffer.from(st.content, "utf8"));
    applied.push({ path: p, action: st.action ?? "edit" });
  }
  return { ok: true, applied };
}
