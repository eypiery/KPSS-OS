#!/usr/bin/env node
// PostToolUse hook (Edit|Write): after a src/domain/** or src/application/**
// file is touched, runs the project's own ESLint config against just that
// file so the P1-A architecture-boundary rules (no-restricted-imports /
// no-restricted-syntax in eslint.config.mjs) surface immediately. ESLint
// config is the source of truth — this script does not reimplement rules.
// Silent when clean; reports eslint's own output back to Claude when not.

import { execFileSync } from "node:child_process";
import path from "node:path";

let input = "";
process.stdin.on("data", (chunk) => {
  input += chunk;
});
process.stdin.on("end", () => {
  let data;
  try {
    data = JSON.parse(input);
  } catch {
    process.exit(0);
  }

  const filePath = data?.tool_input?.file_path || data?.tool_response?.filePath || "";
  const normalized = filePath.replace(/\\/g, "/");
  const isArchScoped = /(^|\/)src\/(domain|application)\//.test(normalized);

  if (!filePath || !isArchScoped) {
    process.exit(0);
  }

  const cwd = data?.cwd || process.cwd();
  const eslintBin = path.join(cwd, "node_modules", "eslint", "bin", "eslint.js");

  let output = "";
  let failed = false;
  try {
    output = execFileSync(process.execPath, [eslintBin, "--no-warn-ignored", filePath], {
      cwd,
      encoding: "utf8",
    });
  } catch (err) {
    failed = true;
    output = `${err.stdout || ""}${err.stderr || ""}`;
  }

  if (failed && output.trim()) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PostToolUse",
          additionalContext: `Architecture boundary lint (KPSS-OS P1-A, eslint.config.mjs) flagged this file:\n\n${output.trim()}`,
        },
      })
    );
  }
  process.exit(0);
});
