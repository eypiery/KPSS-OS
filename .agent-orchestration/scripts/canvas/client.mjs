// Thin client for the Agent Server REST API behind Agent Canvas (http://127.0.0.1:8000, loopback).
// Used by the `canvas` provider transport so every orchestrated agent run shows up as a normal
// conversation in the Agent Canvas UI (the "control center").
import http from "node:http";
import { canvasApiKey, INGRESS_PORT } from "./canvas.mjs";

let cachedKey;
const key = () => (cachedKey ??= canvasApiKey());

export function request(method, pathname, body, { timeoutMs = 30_000 } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      {
        host: "127.0.0.1",
        port: INGRESS_PORT,
        path: pathname,
        method,
        timeout: timeoutMs,
        headers: {
          "X-Session-API-Key": key(),
          ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json;
          try {
            json = text ? JSON.parse(text) : undefined;
          } catch {
            /* non-json */
          }
          resolve({ status: res.statusCode, json, text });
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error(`timeout after ${timeoutMs}ms: ${method} ${pathname}`)));
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

export const TERMINAL = new Set(["idle", "finished", "error", "stuck", "paused", "waiting_for_confirmation", "deleting"]);

/**
 * Start an ACP conversation and (optionally) run it.
 * `agent` is the ACPAgent payload (see providers config); the message is sent as the first turn.
 */
export async function createConversation({ workingDir, agent, prompt, tags = {}, maxIterations }) {
  const body = {
    workspace: { kind: "LocalWorkspace", working_dir: workingDir },
    agent: { kind: "ACPAgent", ...agent },
    confirmation_policy: { kind: "NeverConfirm" },
    initial_message: { role: "user", content: [{ type: "text", text: prompt }], run: true },
    tags,
    autotitle: false,
    ...(maxIterations ? { max_iterations: maxIterations } : {}),
  };
  const r = await request("POST", "/api/conversations", body, { timeoutMs: 120_000 });
  if (r.status >= 300) throw new Error(`create conversation failed (${r.status}): ${r.text.slice(0, 600)}`);
  return r.json;
}

export async function getConversation(id) {
  const r = await request("GET", `/api/conversations/${id}`);
  if (r.status >= 300) throw new Error(`get conversation ${id} failed (${r.status}): ${r.text.slice(0, 300)}`);
  return r.json;
}

export async function finalResponse(id) {
  const r = await request("GET", `/api/conversations/${id}/agent_final_response`);
  if (r.status >= 300) return { ok: false, status: r.status, text: r.text.slice(0, 300) };
  return { ok: true, ...r.json };
}

export async function listEvents(id, limit = 100) {
  const r = await request("GET", `/api/conversations/${id}/events/search?limit=${limit}`);
  return r.status < 300 ? r.json : { items: [], error: r.text.slice(0, 300) };
}

export async function deleteConversation(id) {
  return request("DELETE", `/api/conversations/${id}`);
}

export async function pause(id) {
  return request("POST", `/api/conversations/${id}/pause`);
}

/**
 * Poll until the run is over (or the deadline passes).
 * ACP startup (spawn + initialize + new session) happens while the status still reads `idle`, so
 * `idle` only counts as "done" once we have seen `running`, or after `startGraceMs` without ever
 * seeing it (the run never started). `finished` / `error` / `stuck` are final immediately.
 */
export async function waitUntilSettled(id, { timeoutMs, pollMs = 2000, startGraceMs = 150_000, onTick } = {}) {
  const started = Date.now();
  const deadline = started + timeoutMs;
  let sawRunning = false;
  for (;;) {
    const info = await getConversation(id);
    const st = info.execution_status;
    onTick?.(st, info);
    if (st === "running") sawRunning = true;
    else if (st === "finished" || st === "error" || st === "stuck" || st === "waiting_for_confirmation" || st === "deleting") {
      return { status: st, info, timedOut: false, sawRunning };
    } else if (st === "idle" || st === "paused") {
      if (sawRunning) return { status: st, info, timedOut: false, sawRunning };
      if (Date.now() - started > startGraceMs) return { status: "never_started", info, timedOut: false, sawRunning };
    }
    if (Date.now() > deadline) return { status: st, info, timedOut: true, sawRunning };
    await new Promise((r) => setTimeout(r, pollMs));
  }
}
