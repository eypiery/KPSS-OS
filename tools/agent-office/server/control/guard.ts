// Request guards for the control endpoints. A control request must prove all of:
//   - it comes from this machine (loopback peer address) to a loopback Host (no DNS rebinding);
//   - it was sent by the office page itself: Origin present and loopback, Sec-Fetch-Site same-origin when sent;
//   - it is a JSON request (a cross-site HTML form cannot send application/json without a CORS preflight,
//     and the bridge answers no preflight);
//   - it carries the per-start token that only a same-origin page can read (GET /api/control);
//   - it has no query string and a tiny body.
import crypto from "node:crypto";
import type http from "node:http";
import { CONTROL_HEADER_TOKEN } from "../../shared/control";

export const MAX_CONTROL_BODY = 256;

export function isLoopbackAddress(addr: string | undefined | null): boolean {
  if (!addr) return false;
  const a = addr.toLowerCase();
  if (a === "::1") return true;
  const v4 = a.startsWith("::ffff:") ? a.slice(7) : a;
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v4);
}

export function allowedOrigins(port: number): string[] {
  return [`http://127.0.0.1:${port}`, `http://localhost:${port}`, `http://[::1]:${port}`];
}

export function newControlToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

function sameToken(given: string | undefined, expected: string): boolean {
  if (!given || given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export type GuardResult = { ok: true } | { ok: false; status: number; error: string };

export function guardControlRequest(req: Pick<http.IncomingMessage, "headers" | "url" | "socket">, port: number, token: string): GuardResult {
  if (!isLoopbackAddress(req.socket?.remoteAddress)) return { ok: false, status: 403, error: "control requests must come from this machine" };
  const host = req.headers.host?.toLowerCase();
  if (!host || ![`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(host)) return { ok: false, status: 403, error: "forbidden host" };
  const origin = req.headers.origin?.toLowerCase();
  if (!origin || !allowedOrigins(port).includes(origin)) return { ok: false, status: 403, error: "control requests need the office page's own Origin" };
  const site = req.headers["sec-fetch-site"];
  if (site !== undefined && site !== "same-origin") return { ok: false, status: 403, error: "cross-site control request refused" };
  const type = String(req.headers["content-type"] ?? "").toLowerCase();
  if (!/^application\/json(\s*;|$)/.test(type)) return { ok: false, status: 415, error: "control requests must be application/json" };
  if ((req.url ?? "").includes("?")) return { ok: false, status: 400, error: "control requests take no query parameters" };
  const given = req.headers[CONTROL_HEADER_TOKEN];
  if (!sameToken(Array.isArray(given) ? given[0] : given, token)) return { ok: false, status: 403, error: "missing or wrong control token" };
  return { ok: true };
}

/** Reads at most MAX_CONTROL_BODY bytes; resolves null when the body is larger or not JSON. */
export function readJsonBody(req: http.IncomingMessage, max = MAX_CONTROL_BODY): Promise<{ ok: true; value: unknown } | { ok: false; error: string; status?: number }> {
  return new Promise((resolve) => {
    let size = 0;
    const chunks: Buffer[] = [];
    let done = false;
    const finish = (r: { ok: true; value: unknown } | { ok: false; error: string; status?: number }) => {
      if (!done) {
        done = true;
        resolve(r);
      }
    };
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > max) {
        // stop buffering but drain the rest, so the client still gets a proper 413 instead of a reset
        finish({ ok: false, error: `body larger than ${max} bytes`, status: 413 });
        chunks.length = 0;
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (done) return;
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (!text) return finish({ ok: true, value: {} });
      try {
        finish({ ok: true, value: JSON.parse(text) as unknown });
      } catch {
        finish({ ok: false, error: "body is not valid JSON" });
      }
    });
    req.on("error", () => finish({ ok: false, error: "request error" }));
  });
}
