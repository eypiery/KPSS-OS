// Loopback-only HTTP server. READ PATH: GET-only JSON API, one SSE stream and the built UI; no read endpoint accepts a
// path, a command, a git argument or a body (the only input is an event cursor validated against SAFE_ID).
// CONTROL PATH (separate module, server/control/*): exactly three POST endpoints — continue, stop, status — each
// mapped at compile time to one canonical orchestrator CLI, behind the guards in control/guard.ts.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { OrchestratorAdapter } from "./adapter";
import { LOOPBACK_HOST } from "./config";
import { PathRejected, SAFE_ID, resolveInside } from "./safe-path";
import { CONTROL_ACTIONS, type ControlAction } from "../shared/control";
import type { ControlPlane } from "./control/plane";
import { guardControlRequest, isLoopbackAddress, readJsonBody } from "./control/guard";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Resource-Policy": "same-origin",
};

const MAX_STREAMS = 16;
const HEARTBEAT_MS = 15_000;

export interface ServerOptions {
  adapter: OrchestratorAdapter;
  port: number;
  distDir: string;
  /** The control plane; absent/null = read-only office (V1 behaviour). */
  control?: ControlPlane | null;
  /** Per-start token every control POST must carry (served only to same-origin pages by GET /api/control). */
  controlToken?: string;
}

const CONTROL_PATH = /^\/api\/control\/(continue|stop|status)$/;

/** Host header allowlist — blocks DNS-rebinding pages from reading the API through a hostile domain. */
export function isAllowedHost(host: string | undefined, port: number): boolean {
  if (!host) return false;
  return [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(host.toLowerCase());
}

export function isAllowedOrigin(origin: string | undefined, port: number): boolean {
  if (!origin) return true; // same-origin GETs and EventSource from our own page may omit it
  return [`http://127.0.0.1:${port}`, `http://localhost:${port}`, `http://[::1]:${port}`].includes(origin.toLowerCase());
}

export function parseCursor(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return SAFE_ID.test(raw) ? raw : null;
}

export function createOfficeServer({ adapter, port, distDir, control = null, controlToken = "" }: ServerOptions): http.Server {
  let streams = 0;

  const send = (res: http.ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  };

  const server = http.createServer((req, res) => {
    if (!isLoopbackAddress(req.socket.remoteAddress)) return send(res, 403, { error: "loopback clients only" });
    if (!isAllowedHost(req.headers.host, port) || !isAllowedOrigin(req.headers.origin, port)) return send(res, 403, { error: "forbidden host or origin" });
    const url = new URL(req.url ?? "/", `http://${LOOPBACK_HOST}:${port}`);

    if (url.pathname === "/api/control" || url.pathname.startsWith("/api/control/")) return handleControl(req, res, url);
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      return send(res, 405, { error: "read-only: only GET is supported" });
    }

    switch (url.pathname) {
      case "/api/health":
        // the READ path's health (V1 contract); the control plane reports itself at /api/control
        return send(res, 200, { ok: true, mode: adapter.mode, readOnly: true });
      case "/api/snapshot":
        return send(res, 200, adapter.getSnapshot());
      case "/api/events":
        return send(res, 200, adapter.getEventsSince(parseCursor(url.searchParams.get("since"))));
      case "/api/tasks":
        return send(res, 200, { tasks: adapter.getTasks() });
      case "/api/stream": {
        if (streams >= MAX_STREAMS) return send(res, 503, { error: "too many open streams" });
        streams++;
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", Connection: "keep-alive" });
        const write = (type: string, data: unknown, id?: string | null) => res.write(`${id ? `id: ${id}\n` : ""}event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
        const cursor = parseCursor(url.searchParams.get("since") ?? (req.headers["last-event-id"] as string | undefined));
        res.write("retry: 2000\n\n");
        write("snapshot", { type: "snapshot", snapshot: adapter.getSnapshot() });
        const backlog = adapter.getEventsSince(cursor);
        write("events", { type: "events", events: backlog.events, cursor: backlog.cursor }, backlog.cursor);
        // control state changes with the snapshot (availability) and with control actions; sent only when it changed
        let lastControl = "";
        const pushControl = () => {
          if (!control) return;
          const json = JSON.stringify({ type: "control", control: control.state() });
          if (json !== lastControl) {
            lastControl = json;
            res.write(`event: control\ndata: ${json}\n\n`);
          }
        };
        pushControl();
        const off = adapter.subscribe((u) => {
          write("snapshot", { type: "snapshot", snapshot: u.snapshot });
          if (u.events.length) write("events", { type: "events", events: u.events, cursor: u.events.at(-1)?.id ?? null }, u.events.at(-1)?.id);
          pushControl();
        });
        const offControl = control?.subscribe(pushControl) ?? (() => {});
        const beat = setInterval(() => res.write(": keep-alive\n\n"), HEARTBEAT_MS);
        req.on("close", () => {
          streams--;
          clearInterval(beat);
          off();
          offControl();
        });
        return;
      }
      default:
        if (url.pathname.startsWith("/api/")) return send(res, 404, { error: "unknown endpoint" });
        return serveStatic(url.pathname, res, distDir);
    }
  });
  /** /api/control[/…]: GET state (and the token) for the office page; POST one of the three allowlisted actions. */
  function handleControl(req: http.IncomingMessage, res: http.ServerResponse, url: URL): void {
    if (url.pathname === "/api/control" || url.pathname === "/api/control/status") {
      if (req.method === "GET" || req.method === "HEAD") {
        if (!control) return send(res, 200, { mode: "off", available: false, reason: "this office runs read-only (AGENT_OFFICE_CONTROL=off)" });
        const state = control.state();
        // the token only goes to /api/control: same-origin pages can read it, cross-origin pages cannot (no CORS)
        return send(res, 200, url.pathname === "/api/control" ? { ...state, token: controlToken } : { last: state.last.status, inFlight: state.inFlight.status, command: state.commands.status });
      }
    }
    // control paths must be byte-exact: no dot segments, no encoded characters, no trailing slash tricks
    const rawPath = (req.url ?? "").split("?")[0];
    if (rawPath !== url.pathname) return send(res, 400, { error: "non-canonical control path" });
    const m = CONTROL_PATH.exec(url.pathname);
    if (!m) return send(res, 404, { error: "unknown control endpoint" });
    if (req.method !== "POST") {
      res.setHeader("Allow", url.pathname === "/api/control/status" ? "GET, HEAD, POST" : "POST");
      return send(res, 405, { error: "control actions are POST only" });
    }
    if (!control) return send(res, 503, { error: "control is off: this office runs read-only" });
    const action = m[1] as ControlAction;
    if (!(CONTROL_ACTIONS as readonly string[]).includes(action)) return send(res, 404, { error: "unknown control endpoint" });
    const g = guardControlRequest(req, port, controlToken);
    if (!g.ok) return send(res, g.status, { error: g.error });
    void readJsonBody(req).then((b) => {
      if (!b.ok) return send(res, b.status ?? 400, { error: b.error });
      const r = control.request(action, b.value);
      send(res, r.status, r.response);
    });
  }

  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  return server;
}

function serveStatic(pathname: string, res: http.ServerResponse, distDir: string): void {
  const index = path.join(distDir, "index.html");
  if (!fs.existsSync(index)) {
    res.writeHead(503, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
    res.end("UI bundle not built. Run `npm run build` in tools/agent-office.");
    return;
  }
  let file = index;
  try {
    const rel = decodeURIComponent(pathname).replace(/^\/+/, "");
    if (rel) {
      const candidate = resolveInside(distDir, rel);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) file = candidate;
    }
  } catch (e) {
    if (e instanceof PathRejected || e instanceof URIError) {
      res.writeHead(400, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
      res.end("bad path");
      return;
    }
    throw e;
  }
  const ext = path.extname(file);
  res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": MIME[ext] ?? "application/octet-stream", "Cache-Control": file === index ? "no-store" : "public, max-age=3600" });
  fs.createReadStream(file).pipe(res);
}
