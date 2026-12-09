/**
 * @fileoverview SSRF-safe outbound HTTP fetch (W11-I, WAVE11 §4; §SEC29/§SEC38).
 *
 * Every hop (the first request and each redirect):
 *  1. parses the URL; only `https:` is allowed (`http:` only with `allowInsecureForTests`); URLs carrying
 *     credentials are refused;
 *  2. resolves the host ONCE (an IP-literal host is never sent to DNS) and checks EVERY resolved address against
 *     `ip-policy`; one blocked address rejects the hop;
 *  3. dials the first checked address PINNED through the `lookup` option of `node:https` / `node:http`, so a second
 *     DNS answer can never redirect the socket (DNS rebinding); TLS SNI and certificate checks still use the
 *     original host name;
 *  4. follows at most `maxRedirects` (default and hard cap 3) redirects, re-running 1–3 for each `Location`;
 *  5. enforces an overall deadline (`timeoutMs`) and a response-size cap (`maxResponseBytes`).
 *
 * Nothing is opened before the checks pass: the transport is called only with a checked, pinned address. Both the
 * resolver and the transport are injectable (tests count transport calls as the "socket spy").
 */

import { lookup as dnsLookup } from "node:dns/promises";
import * as http from "node:http";
import * as https from "node:https";
import type { LookupFunction } from "node:net";
import { checkAddress, isIpLiteralHost, type IpFamily } from "./ip-policy.js";

export type SsrfErrorCode =
  | "INVALID_URL"
  | "SCHEME_NOT_ALLOWED"
  | "CREDENTIALS_IN_URL"
  | "DNS_FAILED"
  | "DNS_EMPTY"
  | "ADDRESS_BLOCKED"
  | "TOO_MANY_REDIRECTS"
  | "REDIRECT_WITHOUT_LOCATION"
  | "RESPONSE_TOO_LARGE"
  | "TIMEOUT"
  | "TRANSPORT_FAILED";

export class SsrfBlockedError extends Error {
  constructor(
    readonly code: SsrfErrorCode,
    message: string,
    readonly url?: string,
  ) {
    super(message);
    this.name = "SsrfBlockedError";
  }
}

export interface ResolvedAddress {
  readonly address: string;
  readonly family: IpFamily;
}

/** Resolves a host name to ALL of its addresses. */
export type HostResolver = (hostname: string) => Promise<ResolvedAddress[]>;

/** A fully checked request: the transport must connect to `pinnedAddress` and nothing else. */
export interface PinnedRequest {
  readonly url: URL;
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: Buffer;
  readonly pinnedAddress: string;
  readonly pinnedFamily: IpFamily;
  readonly maxResponseBytes: number;
  readonly signal: AbortSignal;
}

export interface TransportResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  readonly body: Buffer;
}

export type PinnedTransport = (request: PinnedRequest) => Promise<TransportResponse>;

export interface SsrfSafeFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string | Uint8Array;
  /** Overall deadline for the whole fetch including redirects. Default 10 000 ms. */
  timeoutMs?: number;
  /** Response body cap in bytes. Default 1 MiB. */
  maxResponseBytes?: number;
  /** Redirects to follow (0–3). Default 3; values above 3 are clamped to 3. */
  maxRedirects?: number;
  /** Allow `http:` (tests only). `https:` is the only scheme otherwise. */
  allowInsecureForTests?: boolean;
  resolver?: HostResolver;
  transport?: PinnedTransport;
}

export interface SsrfSafeResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  readonly body: Buffer;
  /** The URL that produced this response (after redirects). */
  readonly url: string;
  readonly redirects: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_RESPONSE_BYTES = 1024 * 1024;
export const MAX_REDIRECTS_CAP = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export const defaultResolver: HostResolver = async (hostname) => {
  const results = await dnsLookup(hostname, { all: true, verbatim: true });
  return results.map((r) => ({ address: r.address, family: r.family === 6 ? 6 : 4 }) as ResolvedAddress);
};

/**
 * Builds a `lookup` function that ignores the requested host name and always answers with the pinned address.
 * Used by the default transport so `node:https` dials exactly the checked IP.
 */
export function pinnedLookup(address: string, family: IpFamily): LookupFunction {
  return ((_hostname: string, options: unknown, callback: unknown) => {
    const cb = (typeof options === "function" ? options : callback) as (...args: unknown[]) => void;
    const opts = (typeof options === "object" && options !== null ? options : {}) as { all?: boolean };
    if (opts.all) cb(null, [{ address, family }]);
    else cb(null, address, family);
  }) as LookupFunction;
}

/** Default transport: `node:https` (or `node:http` for allowed test URLs) with the pinned `lookup`. */
export const defaultTransport: PinnedTransport = (req) =>
  new Promise<TransportResponse>((resolve, reject) => {
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    const mod = req.url.protocol === "https:" ? https : http;
    const hostname = req.url.hostname.startsWith("[") ? req.url.hostname.slice(1, -1) : req.url.hostname;
    const request = mod.request(
      {
        protocol: req.url.protocol,
        hostname,
        port: req.url.port === "" ? undefined : Number(req.url.port),
        path: `${req.url.pathname}${req.url.search}`,
        method: req.method,
        headers: req.headers,
        lookup: pinnedLookup(req.pinnedAddress, req.pinnedFamily),
        signal: req.signal,
        agent: false,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          if (settled) return;
          size += chunk.length;
          if (size > req.maxResponseBytes) {
            fail(new SsrfBlockedError("RESPONSE_TOO_LARGE", `response exceeds ${req.maxResponseBytes} bytes`));
            request.destroy();
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          if (settled) return;
          settled = true;
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) });
        });
        res.on("error", fail);
      },
    );
    request.on("error", fail);
    if (req.body) request.write(req.body);
    request.end();
  });

interface CheckedHop {
  readonly url: URL;
  readonly address: ResolvedAddress;
}

async function checkHop(rawUrl: string, allowInsecure: boolean, resolver: HostResolver): Promise<CheckedHop> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SsrfBlockedError("INVALID_URL", "not an absolute URL", rawUrl);
  }
  const schemeOk = url.protocol === "https:" || (allowInsecure && url.protocol === "http:");
  if (!schemeOk) throw new SsrfBlockedError("SCHEME_NOT_ALLOWED", `scheme ${url.protocol} is not allowed`, rawUrl);
  if (url.username !== "" || url.password !== "") {
    throw new SsrfBlockedError("CREDENTIALS_IN_URL", "URLs with credentials are refused", rawUrl);
  }
  const host = url.hostname.startsWith("[") ? url.hostname.slice(1, -1) : url.hostname;
  if (host.length === 0) throw new SsrfBlockedError("INVALID_URL", "missing host", rawUrl);

  let addresses: ResolvedAddress[];
  if (isIpLiteralHost(host)) {
    const verdict = checkAddress(host);
    if (!verdict.allowed || verdict.family === null) {
      throw new SsrfBlockedError("ADDRESS_BLOCKED", `address ${verdict.address} is blocked (${verdict.reason})`, rawUrl);
    }
    return { url, address: { address: verdict.address, family: verdict.family } };
  }
  try {
    addresses = await resolver(host);
  } catch (err) {
    throw new SsrfBlockedError("DNS_FAILED", `DNS resolution failed: ${String(err)}`, rawUrl);
  }
  if (addresses.length === 0) throw new SsrfBlockedError("DNS_EMPTY", "DNS returned no address", rawUrl);
  for (const candidate of addresses) {
    const verdict = checkAddress(candidate.address);
    if (!verdict.allowed) {
      throw new SsrfBlockedError(
        "ADDRESS_BLOCKED",
        `host ${host} resolves to blocked address ${verdict.address} (${verdict.reason})`,
        rawUrl,
      );
    }
  }
  return { url, address: addresses[0] };
}

function headerValue(headers: TransportResponse["headers"], name: string): string | undefined {
  const value = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

/** Fetches `rawUrl` under the SSRF policy. Throws `SsrfBlockedError` on any policy or transport failure. */
export async function ssrfSafeFetch(rawUrl: string, options: SsrfSafeFetchOptions = {}): Promise<SsrfSafeResponse> {
  const resolver = options.resolver ?? defaultResolver;
  const transport = options.transport ?? defaultTransport;
  const allowInsecure = options.allowInsecureForTests === true;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  const maxRedirects = Math.max(0, Math.min(options.maxRedirects ?? MAX_REDIRECTS_CAP, MAX_REDIRECTS_CAP));
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let method = (options.method ?? "GET").toUpperCase();
  let body = options.body === undefined ? undefined : Buffer.from(options.body);
  let headers: Record<string, string> = { ...(options.headers ?? {}) };
  let currentUrl = rawUrl;

  try {
    for (let redirects = 0; ; redirects++) {
      const hop = await checkHop(currentUrl, allowInsecure, resolver);
      if (timedOut) throw new SsrfBlockedError("TIMEOUT", `timed out after ${timeoutMs} ms`, currentUrl);

      let response: TransportResponse;
      try {
        response = await transport({
          url: hop.url,
          method,
          headers,
          body,
          pinnedAddress: hop.address.address,
          pinnedFamily: hop.address.family,
          maxResponseBytes,
          signal: controller.signal,
        });
      } catch (err) {
        if (err instanceof SsrfBlockedError) throw err;
        if (timedOut) throw new SsrfBlockedError("TIMEOUT", `timed out after ${timeoutMs} ms`, currentUrl);
        throw new SsrfBlockedError("TRANSPORT_FAILED", `transport failed: ${String(err)}`, currentUrl);
      }
      if (response.body.length > maxResponseBytes) {
        throw new SsrfBlockedError("RESPONSE_TOO_LARGE", `response exceeds ${maxResponseBytes} bytes`, currentUrl);
      }

      if (!REDIRECT_STATUSES.has(response.status)) {
        return { status: response.status, headers: response.headers, body: response.body, url: hop.url.toString(), redirects };
      }
      if (redirects >= maxRedirects) {
        throw new SsrfBlockedError("TOO_MANY_REDIRECTS", `more than ${maxRedirects} redirects`, currentUrl);
      }
      const location = headerValue(response.headers, "location");
      if (!location) throw new SsrfBlockedError("REDIRECT_WITHOUT_LOCATION", "redirect without Location", currentUrl);
      const next = new URL(location, hop.url);
      if (next.origin !== hop.url.origin) {
        // Never forward credentials to another origin.
        headers = Object.fromEntries(
          Object.entries(headers).filter(([k]) => !["authorization", "cookie", "proxy-authorization"].includes(k.toLowerCase())),
        );
      }
      if (response.status === 303 || ((response.status === 301 || response.status === 302) && method !== "GET" && method !== "HEAD")) {
        method = "GET";
        body = undefined;
      }
      currentUrl = next.toString();
    }
  } finally {
    clearTimeout(timer);
  }
}
