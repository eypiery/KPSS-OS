#!/usr/bin/env node
// E1 stable ownership anchor.
//
// Codex findings addressed:
//   (1) using npx/npm as the leader is unsafe — it can exit before a
//       slower descendant. This process is exec'd in place of the service
//       command instead (inheriting the exact PID/PGID/SID already written
//       + read-back-verified into the ownership record) and spawns the
//       real service command as a CHILD, never exec.
//   (2) an earlier version of this file self-exited after an unconditional
//       120-second "safety ceiling" even while descendants were still
//       alive, destroying the ownership anchor mid-teardown. There is NO
//       such ceiling any more: as long as ANY other member of this
//       process's own group exists, this process stays alive,
//       unconditionally. A long-elapsed drain only ever logs a warning. The
//       Bash-side cleanup path owns the only bounded-wait + SIGKILL
//       authority (~5s); this process never second-guesses it with its own
//       kill timer.
//   (3) uncaughtException / unhandledRejection are caught so an unexpected
//       runtime error in this process cannot silently destroy the
//       ownership anchor while a descendant is still alive — it marks a
//       failure state (reflected in the eventual exit code once the group
//       actually drains) rather than crashing away. This is not a claim of
//       protection against uncatchable OS/runtime fatal crashes.
//
// Usage: node e1-service-supervisor.mjs <svc> <token> -- <cmd> [args...]

import { spawn } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";

const SAFE_RE = /^[A-Za-z0-9_.-]+$/;
const DRAIN_POLL_MS = 250;
const DRAIN_WARN_MS = 120_000; // log-only threshold — NEVER a self-exit trigger

function fail(msg) {
  process.stderr.write(`e1-service-supervisor: ${msg}\n`);
  process.exit(1);
}

function parseArgs(argv) {
  const sepIdx = argv.indexOf("--");
  if (sepIdx < 2) fail("usage: e1-service-supervisor.mjs <svc> <token> -- <cmd> [args...]");
  const svc = argv[0];
  const token = argv[1];
  const cmd = argv.slice(sepIdx + 1);
  if (cmd.length === 0) fail("no command given after --");
  return { svc, token, cmd };
}

const { svc, token, cmd } = parseArgs(process.argv.slice(2));
if (!SAFE_RE.test(svc) || !SAFE_RE.test(token)) fail("unsafe svc/token argument");

const anchorPid = process.pid; // == pgid == sid (setsid'd + exec'd in place; PID never changes from here)

const expectedOwn = `KPSS_E1_OWN=${token}:${svc}`;
if (process.env.KPSS_E1_OWN !== `${token}:${svc}`) {
  fail(`own environment does not carry the expected ${expectedOwn} — refusing to become the ownership anchor`);
}

let failureState = false;
function markFailure(context, err) {
  failureState = true;
  const detail = err && err.stack ? err.stack : String(err);
  process.stderr.write(`e1-service-supervisor: ${context}: ${detail}\n`);
}

// A supervisor that crashes away destroys the ownership anchor exactly like
// the npx leader-exit bug it exists to fix — so realistically catchable
// runtime errors are caught and turned into a failure state, never an
// immediate exit while a descendant might still be alive.
process.on("uncaughtException", (err) => {
  markFailure("uncaught exception (anchor remains alive)", err);
});
process.on("unhandledRejection", (reason) => {
  markFailure("unhandled rejection (anchor remains alive)", reason);
});

// TEST-ONLY hook: inject an async exception after the child has been
// spawned, to prove the handlers above keep the anchor alive with a live
// descendant rather than crashing the process away.
if (process.env.E1_TEST_INJECT_EXCEPTION === "1") {
  setTimeout(() => {
    throw new Error("e1-service-supervisor: TEST-injected exception");
  }, 200);
}

// --- exact process-group membership by PGID only (no name/pattern matching) ---
function groupMemberCountExcludingSelf() {
  let entries;
  try {
    entries = readdirSync("/proc");
  } catch {
    return -1; // /proc unreadable — unknown; caller must NOT treat this as "drained"
  }
  let count = 0;
  for (const name of entries) {
    if (!/^[0-9]+$/.test(name)) continue;
    const pid = Number(name);
    if (pid === anchorPid) continue; // the anchor itself never counts as a surviving descendant
    let stat;
    try {
      stat = readFileSync(`/proc/${name}/stat`, "latin1");
    } catch {
      continue; // vanished mid-scan — not a survivor
    }
    const close = stat.lastIndexOf(")");
    if (close === -1) continue;
    const rest = stat.slice(close + 2).split(" ");
    const pgrp = Number(rest[2]);
    if (pgrp === anchorPid) count++;
  }
  return count;
}

let draining = false;
let drainStartedAt = 0;
let warned = false;

function beginDrainWatch() {
  if (draining) return;
  draining = true;
  drainStartedAt = Date.now();
  pollDrain();
}

function pollDrain() {
  const n = groupMemberCountExcludingSelf();
  if (n === 0) {
    process.exit(failureState ? 1 : 0);
    return;
  }
  // n < 0 ("/proc unreadable", state unknown) or n > 0 (descendants remain):
  // the anchor stays alive, unconditionally. There is NO ceiling here that
  // ends the anchor's life while n != 0 — a long-lived descendant is
  // exactly the scenario this anchor exists to stay provable through.
  if (!warned && Date.now() - drainStartedAt > DRAIN_WARN_MS) {
    warned = true;
    process.stderr.write(
      `e1-service-supervisor: WARNING: ${n} descendant(s) still alive ${DRAIN_WARN_MS}ms after shutdown began; ` +
      "remaining the ownership anchor (Bash cleanup owns the bounded-wait/SIGKILL decision, not this process)\n"
    );
  }
  setTimeout(pollDrain, DRAIN_POLL_MS);
}

// Node's default action for SIGTERM/SIGINT is immediate termination. The
// whole point of this process is to NOT do that — the process GROUP signal
// (kill -TERM -PGID, sent by the bash-side cleanup) already reaches every
// member directly from the kernel; this handler's only job is to keep the
// anchor alive and start watching for the group to actually drain.
process.on("SIGTERM", beginDrainWatch);
process.on("SIGINT", beginDrainWatch);

let child;
try {
  child = spawn(cmd[0], cmd.slice(1), {
    stdio: "inherit",
    env: process.env,
    detached: false, // stays in THIS process's group — never a new session/group of its own
  });
} catch (err) {
  markFailure("failed to start service command", err);
  beginDrainWatch();
}

if (child) {
  child.on("error", (err) => {
    markFailure("service command spawn error", err);
    beginDrainWatch();
  });

  // The immediate child (npx) exiting does NOT mean the service tree has
  // drained — tsx, the service Node process, or a grandchild may still be
  // running under the same process group. Only exit once group membership
  // (excluding this anchor) is actually zero, exactly the case Codex
  // reproduced with the real npx/tsx chain. A nonzero, non-signal exit is
  // recorded as a failure state so the eventual exit code reflects it.
  child.on("exit", (code, signal) => {
    if (signal === null && code !== 0) {
      markFailure(`service command exited with code ${code}`, new Error(`nonzero exit ${code}`));
    }
    beginDrainWatch();
  });
}
