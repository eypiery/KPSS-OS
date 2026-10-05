// Prompt construction for the model-based roles. Templates live in agents/*.md (human-editable);
// this module only substitutes values and keeps prompts within sane size limits.
import fs from "node:fs";
import path from "node:path";
import { dirs } from "./paths.mjs";

const cache = new Map();
function template(name) {
  if (!cache.has(name)) cache.set(name, fs.readFileSync(path.join(dirs.agents, `${name}.md`), "utf8"));
  return cache.get(name);
}

export function clip(text, max, label = "content") {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n… [${label} truncated: ${text.length - max} more characters]`;
}

export function render(tpl, vars) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (!(k in vars)) throw new Error(`prompt template variable "${k}" was not provided`);
    return String(vars[k]);
  });
}

export function buildPrompt(role, vars) {
  return `${render(template(role), vars)}\n\n${template("_common")}`;
}

const bullets = (items) => items.map((x) => `- ${x}`).join("\n");

export function taskVars(task, extra = {}) {
  return {
    taskId: task.id,
    title: task.title,
    wave: task.wave,
    description: task.description,
    criteria: bullets(task.acceptanceCriteria),
    allowedFiles: bullets(task.allowedFiles),
    attempt: task.attemptCount,
    maxAttempts: extra.maxAttempts ?? 3,
    ...extra,
  };
}

export function feedbackBlock(task, lim = {}) {
  if (!task.lastFeedback) return "";
  const approach =
    task.attemptCount === 2
      ? "This is attempt 2: your previous approach did not pass. Use a DIFFERENT approach, not a minor patch of the same idea."
      : task.attemptCount >= 3
        ? "This is the LAST attempt. Be conservative and precise; if it cannot be done within scope, report `blocked` with the exact reason."
        : "";
  return `## Feedback from the previous attempt (fix exactly this)\n${clip(task.lastFeedback, lim.feedbackChars ?? 12_000, "feedback")}\n${approach}\n`;
}

export const gateSummary = (results) =>
  results.length
    ? results.map((r) => `- ${r.id}: ${r.skipped ? `skipped (${r.reason})` : r.ok ? "pass" : "FAIL"}`).join("\n")
    : "- (no gates applied)";
