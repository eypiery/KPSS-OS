#!/usr/bin/env node
// E1 stable ownership anchor.
//
// Codex found that using npx/npm itself as the process-group leader is
// unsafe: npx can exit before a slower descendant (tsx, the service Node
// process, or a grandchild) has finished shutting down. Once that leader PID
// exits, /proc/<pid>/environ for it disappears, so live-ownership can no
// longer be proven even though owned descendants — and the process group
// itself — are still alive. Cleanup then refuses to escalate to SIGKILL and
// silently reports success while a leaked process tree keeps running.
//
// This script IS the leader instead: it is exec'd in place of the service
// command by e1_launch_service (so it inherits the exact PID that was
// already written + read-back-verified into the ownership record — no
// metadata is rewritten here), and it never execs itself away. It spawns the
// real service command as a CHILD (never exec) and stays alive — remaining a
// provable /proc/<pid>/environ anchor — until every OTHER member of its own
// process group has actually exited, or a generous safety ceiling is hit.
//
// Usage: node e1-service-supervisor.mjs <svc> <token> -- <cmd> [args...]
// (svc/token are used only to assert they still match this process's own
// KPSS_E1_OWN environment entry — a cheap self-consistency check, not a
// rewrite of the ownership record.)

import { spawn } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";

const SAFE_RE = /^[A-Za-z0-9_.-]+$/;
const DRAIN_POLL_MS = 250;
const SAFETY_CEILING_MS = 120_000; // far beyond the bash cleanup's ~5s bounded wait; pure leak-of-last-resort guard.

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

const anchorPid = process.pid; // == pgid == sid (this process was setsid'd + exec'd in place, so its PID is unchanged from the leader that already wrote the ownership record)

const expectedOwn = `KPSS_E1_OWN=${token}:${svc}`;
if (process.env.KPSS_E1_OWN !== `${token}:${svc}`) {
  fail(`own environment does not carry the expected ${expectedOwn} — refusing to become the ownership anchor`);
}

// --- exact process-group membership by PGID only (no name/pattern matching) ---
function groupMemberCountExcludingSelf() {
  let entries;
  try {
    entries = readdirSync("/proc");
  } catch {
    return -1; // /proc unreadable — treat as "unknown", caller decides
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

function beginDrainWatch() {
  if (draining) return;
  draining = true;
  drainStartedAt = Date.now();
  pollDrain();
}

function pollDrain() {
  const n = groupMemberCountExcludingSelf();
  if (n === 0 || Date.now() - drainStartedAt > SAFETY_CEILING_MS) {
    process.exit(0);
    return;
  }
  setTimeout(pollDrain, DRAIN_POLL_MS);
}

// Node's default action for SIGTERM/SIGINT is immediate termination. The
// whole point of this process is to NOT do that — the process GROUP signal
// (kill -TERM -PGID, sent by the bash-side cleanup) already reaches every
// member directly from the kernel, this handler's only job is to keep the
// anchor alive and start watching for the group to actually drain.
process.on("SIGTERM", beginDrainWatch);
process.on("SIGINT", beginDrainWatch);

const child = spawn(cmd[0], cmd.slice(1), {
  stdio: "inherit",
  env: process.env,
  detached: false, // stays in THIS process's group — never a new session/group of its own
});

child.on("error", (err) => {
  process.stderr.write(`e1-service-supervisor: failed to start service command: ${err.message}\n`);
  beginDrainWatch();
});

// The immediate child (npx) exiting does NOT mean the service tree has
// drained — tsx, the service Node process, or a grandchild may still be
// running under the same process group. Only exit once group membership
// (excluding this anchor) is actually zero, exactly the case Codex
// reproduced with the real npx/tsx chain.
child.on("exit", beginDrainWatch);
