/**
 * W11-I — SSRF-safe fetch and IP policy (WAVE11_EXECUTION_BRIEF §4 "W11-I", tests (1)–(3)).
 *
 * (1) every blocked range, and the decimal / octal / hex IPv4 spellings, are rejected before any socket opens
 *     (injected-transport spy = 0 AND a spy on `net.Socket.prototype.connect` = 0 with the real transport);
 * (2) a host resolving to [public, 10.0.0.1] is rejected;
 * (3) a redirect to http://169.254.169.254/ is rejected.
 * Plus: one DNS resolution per hop and the transport dials exactly that checked address (pinning), redirect cap,
 * scheme allowlist, credentials in URL, response-size cap and deadline.
 */

import * as http from "node:http";
import { Socket, type AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkAddress } from "../ip-policy.js";
import {
  SsrfBlockedError,
  defaultTransport,
  pinnedLookup,
  ssrfSafeFetch,
  type HostResolver,
  type PinnedRequest,
  type PinnedTransport,
  type TransportResponse,
} from "../ssrf-safe-fetch.js";

const PUBLIC_V4 = "93.184.216.34";
const PUBLIC_V6 = "2606:2800:220:1:248:1893:25c8:1946";

function ok(body = "ok"): TransportResponse {
  return { status: 200, headers: { "content-type": "text/plain" }, body: Buffer.from(body) };
}

function spyTransport(responses: TransportResponse[] = [ok()]): PinnedTransport & { calls: PinnedRequest[] } {
  const calls: PinnedRequest[] = [];
  const fn = (async (req: PinnedRequest) => {
    calls.push(req);
    return responses[Math.min(calls.length - 1, responses.length - 1)];
  }) as PinnedTransport & { calls: PinnedRequest[] };
  fn.calls = calls;
  return fn;
}

function fixedResolver(map: Record<string, string[]>): HostResolver & { calls: string[] } {
  const calls: string[] = [];
  const fn = (async (host: string) => {
    calls.push(host);
    return (map[host] ?? []).map((address) => ({ address, family: address.includes(":") ? 6 : 4 }) as const);
  }) as HostResolver & { calls: string[] };
  fn.calls = calls;
  return fn;
}

async function expectBlocked(promise: Promise<unknown>, code: string): Promise<SsrfBlockedError> {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(SsrfBlockedError);
  expect((err as SsrfBlockedError).code).toBe(code);
  return err as SsrfBlockedError;
}

const BLOCKED_LITERALS: ReadonlyArray<[string, string]> = [
  ["0.0.0.0/8", "0.1.2.3"],
  ["10/8", "10.0.0.1"],
  ["100.64/10", "100.64.0.1"],
  ["100.64/10 top", "100.127.255.254"],
  ["127/8", "127.0.0.1"],
  ["127/8 other", "127.10.20.30"],
  ["169.254/16 metadata", "169.254.169.254"],
  ["169.254/16", "169.254.1.1"],
  ["172.16/12 low", "172.16.0.1"],
  ["172.16/12 high", "172.31.255.255"],
  ["192.168/16", "192.168.1.1"],
  ["198.18/15", "198.19.0.1"],
  ["multicast", "224.0.0.1"],
  ["multicast high", "239.255.255.255"],
  ["reserved", "240.0.0.1"],
  ["broadcast", "255.255.255.255"],
  ["::", "[::]"],
  ["::1", "[::1]"],
  ["fc00::/7", "[fc00::1]"],
  ["fd00::/8 (in fc00::/7)", "[fd12:3456::1]"],
  ["fe80::/10", "[fe80::1]"],
  ["ff00::/8", "[ff02::1]"],
  ["IPv4-mapped loopback", "[::ffff:127.0.0.1]"],
  ["IPv4-mapped metadata", "[::ffff:169.254.169.254]"],
  ["IPv4-mapped 10/8 hex form", "[::ffff:a00:1]"],
  ["64:ff9b::/96", "[64:ff9b::a00:1]"],
  ["fd00:ec2::254", "[fd00:ec2::254]"],
  ["decimal 127.0.0.1", "2130706433"],
  ["octal 127.0.0.1", "0177.0.0.1"],
  ["hex short 127.0.0.1", "0x7f.1"],
  ["hex 169.254.169.254", "0xa9fea9fe"],
];

describe("W11-I (1) blocked ranges and spellings are rejected before any socket opens", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(BLOCKED_LITERALS)("%s (%s) → ADDRESS_BLOCKED, transport and DNS never called", async (_label, host) => {
    const transport = spyTransport();
    const resolver = fixedResolver({});
    await expectBlocked(ssrfSafeFetch(`https://${host}/path`, { transport, resolver }), "ADDRESS_BLOCKED");
    expect(transport.calls).toHaveLength(0);
    expect(resolver.calls).toHaveLength(0); // IP literals never reach DNS
  });

  it("the real transport opens no socket for a blocked literal (Socket.prototype.connect spy = 0)", async () => {
    const connect = vi.spyOn(Socket.prototype, "connect");
    for (const [, host] of BLOCKED_LITERALS) {
      await expectBlocked(ssrfSafeFetch(`https://${host}/`), "ADDRESS_BLOCKED");
    }
    expect(connect).not.toHaveBeenCalled();
  });

  it("the policy itself reads the legacy spellings as IPv4 (not only after URL normalisation)", () => {
    expect(checkAddress("2130706433")).toMatchObject({ allowed: false, address: "127.0.0.1", reason: "127.0.0.0/8" });
    expect(checkAddress("0177.0.0.1")).toMatchObject({ allowed: false, address: "127.0.0.1" });
    expect(checkAddress("0x7f.1")).toMatchObject({ allowed: false, address: "127.0.0.1" });
    expect(checkAddress("017700000001")).toMatchObject({ allowed: false, address: "127.0.0.1" });
    expect(checkAddress("10.1")).toMatchObject({ allowed: false, address: "10.0.0.1" });
    expect(checkAddress("not-an-ip.example")).toMatchObject({ allowed: false, reason: "NOT_AN_IP_LITERAL" });
  });

  it("public unicast addresses are allowed (v4, v6, IPv4-mapped public)", () => {
    expect(checkAddress(PUBLIC_V4).allowed).toBe(true);
    expect(checkAddress(PUBLIC_V6).allowed).toBe(true);
    expect(checkAddress(`::ffff:${PUBLIC_V4}`).allowed).toBe(true);
    expect(checkAddress("8.8.8.8").allowed).toBe(true);
    expect(checkAddress("172.32.0.1").allowed).toBe(true); // just outside 172.16/12
    expect(checkAddress("100.128.0.1").allowed).toBe(true); // just outside 100.64/10
  });
});

describe("W11-I (2) every resolved address is checked", () => {
  it("a host resolving to [public, 10.0.0.1] is rejected and nothing is dialled", async () => {
    const transport = spyTransport();
    const resolver = fixedResolver({ "mixed.example": [PUBLIC_V4, "10.0.0.1"] });
    const err = await expectBlocked(ssrfSafeFetch("https://mixed.example/x", { transport, resolver }), "ADDRESS_BLOCKED");
    expect(err.message).toContain("10.0.0.1");
    expect(transport.calls).toHaveLength(0);
  });

  it("a v6 private answer among public ones is rejected too", async () => {
    const transport = spyTransport();
    const resolver = fixedResolver({ "mixed6.example": [PUBLIC_V6, "fd00::5"] });
    await expectBlocked(ssrfSafeFetch("https://mixed6.example/", { transport, resolver }), "ADDRESS_BLOCKED");
    expect(transport.calls).toHaveLength(0);
  });

  it("an empty DNS answer fails closed", async () => {
    await expectBlocked(ssrfSafeFetch("https://empty.example/", { transport: spyTransport(), resolver: fixedResolver({}) }), "DNS_EMPTY");
  });

  it("resolves once per hop and dials exactly the checked address (pinning, no second lookup)", async () => {
    const transport = spyTransport();
    const resolver = fixedResolver({ "api.example": [PUBLIC_V4] });
    const res = await ssrfSafeFetch("https://api.example/v1?q=1", { transport, resolver });
    expect(res.status).toBe(200);
    expect(res.body.toString()).toBe("ok");
    expect(resolver.calls).toEqual(["api.example"]);
    expect(transport.calls).toHaveLength(1);
    expect(transport.calls[0].pinnedAddress).toBe(PUBLIC_V4);
    expect(transport.calls[0].url.hostname).toBe("api.example");
  });
});

describe("W11-I (3) redirects are re-checked", () => {
  it("a redirect to http://169.254.169.254/ is rejected (scheme allowlist, default mode)", async () => {
    const transport = spyTransport([{ status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" }, body: Buffer.alloc(0) }]);
    const resolver = fixedResolver({ "api.example": [PUBLIC_V4] });
    await expectBlocked(ssrfSafeFetch("https://api.example/", { transport, resolver }), "SCHEME_NOT_ALLOWED");
    expect(transport.calls).toHaveLength(1); // only the first, checked hop was dialled
  });

  it("a redirect to http://169.254.169.254/ is rejected by the address check even when http is allowed for tests", async () => {
    const transport = spyTransport([{ status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" }, body: Buffer.alloc(0) }]);
    const resolver = fixedResolver({ "api.example": [PUBLIC_V4] });
    await expectBlocked(ssrfSafeFetch("http://api.example/", { transport, resolver, allowInsecureForTests: true }), "ADDRESS_BLOCKED");
    expect(transport.calls).toHaveLength(1);
  });

  it("a redirect to a host that resolves privately is rejected", async () => {
    const transport = spyTransport([{ status: 307, headers: { location: "https://internal.example/" }, body: Buffer.alloc(0) }]);
    const resolver = fixedResolver({ "api.example": [PUBLIC_V4], "internal.example": ["192.168.0.10"] });
    await expectBlocked(ssrfSafeFetch("https://api.example/", { transport, resolver }), "ADDRESS_BLOCKED");
    expect(resolver.calls).toEqual(["api.example", "internal.example"]);
  });

  it("follows at most 3 redirects; the 4th is refused", async () => {
    const hop = (n: number): TransportResponse => ({ status: 302, headers: { location: `https://api.example/${n}` }, body: Buffer.alloc(0) });
    const resolver = fixedResolver({ "api.example": [PUBLIC_V4] });
    const three = spyTransport([hop(1), hop(2), hop(3), ok("done")]);
    const res = await ssrfSafeFetch("https://api.example/0", { transport: three, resolver });
    expect(res.redirects).toBe(3);
    expect(res.url).toBe("https://api.example/3");
    const four = spyTransport([hop(1), hop(2), hop(3), hop(4), ok()]);
    await expectBlocked(ssrfSafeFetch("https://api.example/0", { transport: four, resolver, maxRedirects: 10 }), "TOO_MANY_REDIRECTS");
    expect(four.calls).toHaveLength(4);
  });

  it("drops Authorization and Cookie on a cross-origin redirect", async () => {
    const transport = spyTransport([{ status: 302, headers: { location: "https://other.example/" }, body: Buffer.alloc(0) }, ok()]);
    const resolver = fixedResolver({ "api.example": [PUBLIC_V4], "other.example": [PUBLIC_V4] });
    await ssrfSafeFetch("https://api.example/", { transport, resolver, headers: { Authorization: "Bearer t", Cookie: "c=1", "X-Trace": "1" } });
    expect(transport.calls[0].headers).toMatchObject({ Authorization: "Bearer t", Cookie: "c=1" });
    expect(transport.calls[1].headers).toEqual({ "X-Trace": "1" });
  });
});

describe("W11-I fetch guards", () => {
  it("allows only https unless allowInsecureForTests", async () => {
    const resolver = fixedResolver({ "api.example": [PUBLIC_V4] });
    await expectBlocked(ssrfSafeFetch("http://api.example/", { transport: spyTransport(), resolver }), "SCHEME_NOT_ALLOWED");
    await expectBlocked(ssrfSafeFetch("ftp://api.example/", { transport: spyTransport(), resolver, allowInsecureForTests: true }), "SCHEME_NOT_ALLOWED");
    await expectBlocked(ssrfSafeFetch("file:///etc/passwd", { transport: spyTransport(), resolver }), "SCHEME_NOT_ALLOWED");
    const res = await ssrfSafeFetch("http://api.example/", { transport: spyTransport(), resolver, allowInsecureForTests: true });
    expect(res.status).toBe(200);
  });

  it("refuses URLs with credentials and non-URLs", async () => {
    await expectBlocked(ssrfSafeFetch("https://u:p@api.example/", { transport: spyTransport() }), "CREDENTIALS_IN_URL");
    await expectBlocked(ssrfSafeFetch("not a url", { transport: spyTransport() }), "INVALID_URL");
  });

  it("enforces the response-size cap", async () => {
    const resolver = fixedResolver({ "api.example": [PUBLIC_V4] });
    await expectBlocked(
      ssrfSafeFetch("https://api.example/", { transport: spyTransport([ok("x".repeat(65))]), resolver, maxResponseBytes: 64 }),
      "RESPONSE_TOO_LARGE",
    );
  });

  it("enforces the deadline", async () => {
    const resolver = fixedResolver({ "api.example": [PUBLIC_V4] });
    const hanging: PinnedTransport = (req) =>
      new Promise((_resolve, reject) => req.signal.addEventListener("abort", () => reject(new Error("aborted"))));
    await expectBlocked(ssrfSafeFetch("https://api.example/", { transport: hanging, resolver, timeoutMs: 50 }), "TIMEOUT");
  });
});

describe("W11-I default transport pinning (real node:http socket)", () => {
  it("pinnedLookup answers every host name with the pinned address (both callback forms)", () => {
    const lookup = pinnedLookup("203.0.114.7", 4);
    const single = vi.fn();
    (lookup as unknown as (h: string, o: object, cb: (...a: unknown[]) => void) => void)("evil.example", {}, single);
    expect(single).toHaveBeenCalledWith(null, "203.0.114.7", 4);
    const all = vi.fn();
    (lookup as unknown as (h: string, o: object, cb: (...a: unknown[]) => void) => void)("evil.example", { all: true }, all);
    expect(all).toHaveBeenCalledWith(null, [{ address: "203.0.114.7", family: 4 }]);
  });

  it("defaultTransport dials the pinned address, not the URL host, and caps the body", async () => {
    // The policy is bypassed on purpose here (loopback is blocked by design); this proves only the transport.
    const server = http.createServer((req, res) => {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end(req.url === "/big" ? "y".repeat(5000) : `host=${req.headers.host}`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const controller = new AbortController();
      const base = { method: "GET", headers: {}, pinnedAddress: "127.0.0.1", pinnedFamily: 4 as const, signal: controller.signal };
      const res = await defaultTransport({ ...base, url: new URL(`http://unresolvable-host.invalid:${port}/`), maxResponseBytes: 1024 });
      expect(res.status).toBe(200);
      expect(res.body.toString()).toBe(`host=unresolvable-host.invalid:${port}`);
      await expect(
        defaultTransport({ ...base, url: new URL(`http://unresolvable-host.invalid:${port}/big`), maxResponseBytes: 100 }),
      ).rejects.toMatchObject({ code: "RESPONSE_TOO_LARGE" });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
