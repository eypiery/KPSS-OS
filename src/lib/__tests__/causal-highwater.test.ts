/**
 * W4-R — the BFF's per-session causal highwater cookies (`src/lib/causal-highwater.ts`; PLATFORM_ARCHITECTURE §R6).
 *
 * Per-source cookies (one signed cookie per known source, at most five): a value round-trips only under its own
 * source's name; tampering, another learner / secret / source, an unknown source name, an expired or oversized value
 * read as no entry, and a bad cookie never affects the other sources. Two tabs writing DIFFERENT sources at the same
 * moment both keep their entry (only the same-source race remains, pinned). The legacy single cookie is read, merged and
 * superseded.
 *
 * Legacy signing: a value round-trips for the learner and secret it was signed for; ANY tampering (payload, signature, version,
 * issue time), another learner, another secret, an expired or future-dated value, an oversized value and a correctly
 * signed but non-canonical payload all read as an EMPTY highwater. Size: the largest possible highwater (five sources,
 * max safe sequences) fits the bound. Recording: per source the max, httpOnly / SameSite=Lax / path=/ / bounded maxAge,
 * nothing for a command that emitted nothing, a tampered cookie is replaced, a disabled mechanism writes nothing and warns
 * with the variable NAME only, and no failure (a cookie jar that throws) ever reaches the caller.
 */

import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { LEARNER_HOME_SOURCE_NAMES, type CausalWriteToken } from "@kpss/contracts";

interface CookieOptions {
  httpOnly?: boolean;
  sameSite?: string;
  secure?: boolean;
  path?: string;
  maxAge?: number;
}

const jar = vi.hoisted(() => ({
  values: new Map<string, string>(),
  sets: [] as Array<{ name: string; value: string; options: CookieOptions }>,
  broken: false,
}));

vi.mock("next/headers", () => ({
  cookies: async () => {
    if (jar.broken) throw new Error("cookies() called outside a request scope");
    return {
      get: (name: string) => (jar.values.has(name) ? { name, value: jar.values.get(name)! } : undefined),
      set: (name: string, value: string, options: CookieOptions) => {
        jar.sets.push({ name, value, options });
        jar.values.set(name, value);
      },
    };
  },
}));

import {
  CAUSAL_HIGHWATER_LEGACY_COOKIE,
  CAUSAL_HIGHWATER_MAX_COOKIE_LENGTH,
  CAUSAL_HIGHWATER_MAX_SOURCE_COOKIE_LENGTH,
  CAUSAL_HIGHWATER_SOURCE_COOKIES,
  CAUSAL_HIGHWATER_TTL_SECONDS,
  causalHighwaterSecret,
  readCausalHighwater,
  recordCausalWrite,
  resetCausalHighwaterReport,
  signCausalHighwater,
  signCausalSourceEntry,
  verifyCausalHighwater,
  verifyCausalSourceEntry,
} from "@/lib/causal-highwater";

const USER = "3f2b8c1e-5d4a-4b6f-9e21-0a7c3d9b1e42";
const OTHER = "9a1d2c3b-4e5f-4a6b-8c7d-1e2f3a4b5c6d";
const SECRET = "synthetic-w4r-causal-highwater-secret-0123456789";
const NOW = Date.UTC(2026, 10, 11, 9, 0, 0);
const opts = { userId: USER, secret: SECRET, nowMs: NOW };
const HW: CausalWriteToken[] = [
  { stream: "planner.days", streamSequence: 12 },
  { stream: "progress.review_items", streamSequence: 4 },
];

function forge(payloadText: string, options = opts): string {
  const issuedAt = Math.floor(options.nowMs / 1000).toString(36);
  const payload = Buffer.from(payloadText, "utf8").toString("base64url");
  const sig = createHmac("sha256", options.secret).update(`v1|${options.userId}|${issuedAt}|${payload}`).digest("base64url");
  return `v1.${issuedAt}.${payload}.${sig}`;
}

describe("W4-R causal highwater — legacy single-cookie signing (still read)", () => {
  it("round-trips for the learner and secret it was signed for, in canonical order", () => {
    const value = signCausalHighwater([...HW].reverse(), opts)!;
    expect(value.startsWith("v1.")).toBe(true);
    expect(value).not.toContain(USER);
    expect(verifyCausalHighwater(value, opts)).toEqual(HW);
    // the learner id is bound case-insensitively (the auth layer may render it either way)
    expect(verifyCausalHighwater(value, { ...opts, userId: USER.toUpperCase() })).toEqual(HW);
  });

  it("an empty highwater signs to null (nothing to remember)", () => {
    expect(signCausalHighwater([], opts)).toBeNull();
  });

  it("every tampering reads as empty: payload, signature, version, issue time, separators", () => {
    const value = signCausalHighwater(HW, opts)!;
    const [v, iat, payload, sig] = value.split(".");
    const flip = (s: string, i: number): string => s.slice(0, i) + (s[i] === "A" ? "B" : "A") + s.slice(i + 1);
    const tampered = [
      [v, iat, flip(payload, 0), sig].join("."),
      [v, iat, payload, flip(sig, 5)].join("."),
      ["v2", iat, payload, sig].join("."),
      [v, (Number.parseInt(iat, 36) - 1).toString(36), payload, sig].join("."),
      [v, iat, Buffer.from("planner.days:9999", "utf8").toString("base64url"), sig].join("."),
      `${value}.extra`,
      value.replace(/\./g, "-"),
      "",
    ];
    for (const t of tampered) expect(verifyCausalHighwater(t, opts), t).toEqual([]);
    expect(verifyCausalHighwater(undefined, opts)).toEqual([]);
  });

  it("another learner or another secret reads as empty", () => {
    const value = signCausalHighwater(HW, opts)!;
    expect(verifyCausalHighwater(value, { ...opts, userId: OTHER })).toEqual([]);
    expect(verifyCausalHighwater(value, { ...opts, secret: `${SECRET}-rotated` })).toEqual([]);
  });

  it("an expired or future-dated value reads as empty; within the TTL it is kept", () => {
    const value = signCausalHighwater(HW, opts)!;
    expect(verifyCausalHighwater(value, { ...opts, nowMs: NOW + CAUSAL_HIGHWATER_TTL_SECONDS * 1000 })).toEqual(HW);
    expect(verifyCausalHighwater(value, { ...opts, nowMs: NOW + (CAUSAL_HIGHWATER_TTL_SECONDS + 1) * 1000 })).toEqual([]);
    expect(verifyCausalHighwater(value, { ...opts, nowMs: NOW - 10 * 60 * 1000 })).toEqual([]);
  });

  it("a correctly SIGNED but non-canonical payload is still refused (strict parse)", () => {
    expect(verifyCausalHighwater(forge("planner.days:12"), opts)).toEqual([{ stream: "planner.days", streamSequence: 12 }]);
    for (const bad of ["learner.secrets:1", "planner.days:0", "planner.days:1,planner.days:2", "planner.days:9999999999999999", "x"]) {
      expect(verifyCausalHighwater(forge(bad), opts), bad).toEqual([]);
    }
  });

  it("size bound: the largest possible highwater fits; an oversized value is never parsed", () => {
    const largest = LEARNER_HOME_SOURCE_NAMES.map((stream) => ({ stream, streamSequence: Number.MAX_SAFE_INTEGER }));
    const value = signCausalHighwater(largest, opts)!;
    expect(value.length).toBeLessThanOrEqual(CAUSAL_HIGHWATER_MAX_COOKIE_LENGTH);
    expect(verifyCausalHighwater(value, opts)).toEqual(largest);
    expect(verifyCausalHighwater(value + "A".repeat(CAUSAL_HIGHWATER_MAX_COOKIE_LENGTH), opts)).toEqual([]);
    expect(verifyCausalHighwater("v1.".padEnd(CAUSAL_HIGHWATER_MAX_COOKIE_LENGTH + 1, "a"), opts)).toEqual([]);
  });

  it("the secret: a configured one (>= 32 chars) wins; outside production a local placeholder; production without one disables", () => {
    expect(causalHighwaterSecret({ NODE_ENV: "production", CAUSAL_HIGHWATER_SECRET: SECRET })).toBe(SECRET);
    expect(causalHighwaterSecret({ NODE_ENV: "production" })).toBeNull();
    expect(causalHighwaterSecret({ NODE_ENV: "production", CAUSAL_HIGHWATER_SECRET: "too-short" })).toBeNull();
    const local = causalHighwaterSecret({ NODE_ENV: "development" });
    expect(local).not.toBeNull();
    expect(causalHighwaterSecret({ NODE_ENV: "test", CAUSAL_HIGHWATER_SECRET: "too-short" })).toBe(local);
  });
});

/** A per-source value signed with a chosen source binding and payload (to forge swaps and bad payloads). */
function forgeSource(source: string, payloadText: string, options = opts): string {
  const issuedAt = Math.floor(options.nowMs / 1000).toString(36);
  const payload = Buffer.from(payloadText, "utf8").toString("base64url");
  const sig = createHmac("sha256", options.secret).update(`v2|${source}|${options.userId}|${issuedAt}|${payload}`).digest("base64url");
  return `v2.${issuedAt}.${payload}.${sig}`;
}

describe("W4-R causal highwater — per-source signing", () => {
  const PLAN: CausalWriteToken = { stream: "planner.days", streamSequence: 12 };

  it("one cookie name per known source, five in all, distinct, never the legacy name", () => {
    const names = LEARNER_HOME_SOURCE_NAMES.map((source) => CAUSAL_HIGHWATER_SOURCE_COOKIES[source]);
    expect(names).toHaveLength(5);
    expect(new Set(names).size).toBe(5);
    expect(Object.keys(CAUSAL_HIGHWATER_SOURCE_COOKIES).sort()).toEqual([...LEARNER_HOME_SOURCE_NAMES].sort());
    for (const name of names) {
      expect(name).toMatch(/^kpss_causal_hw_[a-z_]+$/);
      expect(name).not.toBe(CAUSAL_HIGHWATER_LEGACY_COOKIE);
    }
  });

  it("round-trips under its own source only; the learner id is never written and is bound case-insensitively", () => {
    const value = signCausalSourceEntry(PLAN, opts)!;
    expect(value.startsWith("v2.")).toBe(true);
    expect(value).not.toContain(USER);
    expect(verifyCausalSourceEntry("planner.days", value, opts)).toEqual(PLAN);
    expect(verifyCausalSourceEntry("planner.days", value, { ...opts, userId: USER.toUpperCase() })).toEqual(PLAN);
    // the same value under another source's name is refused (the MAC binds the source)
    for (const other of LEARNER_HOME_SOURCE_NAMES.filter((s) => s !== "planner.days")) {
      expect(verifyCausalSourceEntry(other, value, opts), other).toBeUndefined();
    }
  });

  it("unknown source names are refused on both sides", () => {
    const forged = forgeSource("learner.secrets", "learner.secrets:5");
    expect(verifyCausalSourceEntry("learner.secrets", forged, opts)).toBeUndefined();
    expect(verifyCausalSourceEntry("learner.secrets", signCausalSourceEntry(PLAN, opts)!, opts)).toBeUndefined();
    expect(signCausalSourceEntry({ stream: "learner.secrets", streamSequence: 5 } as unknown as CausalWriteToken, opts)).toBeNull();
    expect(signCausalSourceEntry({ stream: "planner.days", streamSequence: 0 }, opts)).toBeNull();
  });

  it("every tampering reads as no entry: payload, signature, version, issue time, separators, another learner / secret", () => {
    const value = signCausalSourceEntry(PLAN, opts)!;
    const [v, iat, payload, sig] = value.split(".");
    const flip = (s: string, i: number): string => s.slice(0, i) + (s[i] === "A" ? "B" : "A") + s.slice(i + 1);
    const tampered = [
      [v, iat, flip(payload, 0), sig].join("."),
      [v, iat, payload, flip(sig, 5)].join("."),
      ["v1", iat, payload, sig].join("."),
      [v, (Number.parseInt(iat, 36) - 1).toString(36), payload, sig].join("."),
      [v, iat, Buffer.from("planner.days:9999", "utf8").toString("base64url"), sig].join("."),
      `${value}.extra`,
      value.replace(/\./g, "-"),
      "",
    ];
    for (const t of tampered) expect(verifyCausalSourceEntry("planner.days", t, opts), t).toBeUndefined();
    expect(verifyCausalSourceEntry("planner.days", undefined, opts)).toBeUndefined();
    expect(verifyCausalSourceEntry("planner.days", value, { ...opts, userId: OTHER })).toBeUndefined();
    expect(verifyCausalSourceEntry("planner.days", value, { ...opts, secret: `${SECRET}-rotated` })).toBeUndefined();
    // a legacy (v1) value is never accepted as a per-source value
    expect(verifyCausalSourceEntry("planner.days", signCausalHighwater([PLAN], opts)!, opts)).toBeUndefined();
  });

  it("a correctly SIGNED payload must be exactly one entry of the cookie's own source", () => {
    expect(verifyCausalSourceEntry("planner.days", forgeSource("planner.days", "planner.days:12"), opts)).toEqual(PLAN);
    for (const bad of ["assessment.exams:3", "planner.days:1,assessment.exams:2", "planner.days:0", "planner.days:9999999999999999", "x"]) {
      expect(verifyCausalSourceEntry("planner.days", forgeSource("planner.days", bad), opts), bad).toBeUndefined();
    }
  });

  it("an expired or future-dated value reads as no entry; within the TTL it is kept", () => {
    const value = signCausalSourceEntry(PLAN, opts)!;
    expect(verifyCausalSourceEntry("planner.days", value, { ...opts, nowMs: NOW + CAUSAL_HIGHWATER_TTL_SECONDS * 1000 })).toEqual(PLAN);
    expect(verifyCausalSourceEntry("planner.days", value, { ...opts, nowMs: NOW + (CAUSAL_HIGHWATER_TTL_SECONDS + 1) * 1000 })).toBeUndefined();
    expect(verifyCausalSourceEntry("planner.days", value, { ...opts, nowMs: NOW - 10 * 60 * 1000 })).toBeUndefined();
  });

  it("size bound: the largest possible entry of every source fits; an oversized value is never parsed", () => {
    for (const stream of LEARNER_HOME_SOURCE_NAMES) {
      const largest: CausalWriteToken = { stream, streamSequence: Number.MAX_SAFE_INTEGER };
      const value = signCausalSourceEntry(largest, opts)!;
      expect(value.length, stream).toBeLessThanOrEqual(CAUSAL_HIGHWATER_MAX_SOURCE_COOKIE_LENGTH);
      expect(verifyCausalSourceEntry(stream, value, opts)).toEqual(largest);
      expect(verifyCausalSourceEntry(stream, value + "A".repeat(CAUSAL_HIGHWATER_MAX_SOURCE_COOKIE_LENGTH), opts)).toBeUndefined();
    }
    expect(verifyCausalSourceEntry("planner.days", "v2.".padEnd(CAUSAL_HIGHWATER_MAX_SOURCE_COOKIE_LENGTH + 1, "a"), opts)).toBeUndefined();
  });
});

describe("W4-R causal highwater — the session cookies", () => {
  let warn: MockInstance<typeof console.warn>;
  const saved = { secret: process.env.CAUSAL_HIGHWATER_SECRET, nodeEnv: process.env.NODE_ENV };

  beforeEach(() => {
    jar.values.clear();
    jar.sets.length = 0;
    jar.broken = false;
    vi.stubEnv("CAUSAL_HIGHWATER_SECRET", SECRET);
    resetCausalHighwaterReport();
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    warn.mockRestore();
    expect(process.env.CAUSAL_HIGHWATER_SECRET).toBe(saved.secret);
  });

  it("records per source the max, each source in its OWN httpOnly SameSite=Lax cookie on / with the bounded maxAge", async () => {
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 5 });
    await recordCausalWrite(USER, { stream: "progress.review_items", streamSequence: 2 });
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 3 }); // lower: keeps 5
    expect(await readCausalHighwater(USER)).toEqual([
      { stream: "planner.days", streamSequence: 5 },
      { stream: "progress.review_items", streamSequence: 2 },
    ]);
    // every write touched only the cookie of its own source
    expect(jar.sets.map((c) => c.name)).toEqual([
      CAUSAL_HIGHWATER_SOURCE_COOKIES["planner.days"],
      CAUSAL_HIGHWATER_SOURCE_COOKIES["progress.review_items"],
      CAUSAL_HIGHWATER_SOURCE_COOKIES["planner.days"],
    ]);
    expect(jar.values.has(CAUSAL_HIGHWATER_LEGACY_COOKIE)).toBe(false);
    for (const set of jar.sets) {
      expect(set.value.length).toBeLessThanOrEqual(CAUSAL_HIGHWATER_MAX_SOURCE_COOKIE_LENGTH);
      expect(set.options).toEqual({ httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: CAUSAL_HIGHWATER_TTL_SECONDS });
    }
  });

  it("an unknown source name is never written, and a cookie under an unknown name is never read", async () => {
    await recordCausalWrite(USER, { stream: "learner.secrets", streamSequence: 3 } as unknown as CausalWriteToken);
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 0 });
    expect(jar.sets).toEqual([]);
    jar.values.set("kpss_causal_hw_learner_secrets", forgeSource("learner.secrets", "learner.secrets:3", { ...opts, nowMs: Date.now() }));
    expect(await readCausalHighwater(USER)).toEqual([]);
  });

  it("a tampered per-source cookie reads as no entry for THAT source only, and is replaced by the next write", async () => {
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 5 });
    await recordCausalWrite(USER, { stream: "analytics.insights", streamSequence: 8 });
    const name = CAUSAL_HIGHWATER_SOURCE_COOKIES["planner.days"];
    const value = jar.values.get(name)!;
    jar.values.set(name, `${value.slice(0, -2)}${value.endsWith("AA") ? "BB" : "AA"}`);
    expect(await readCausalHighwater(USER)).toEqual([{ stream: "analytics.insights", streamSequence: 8 }]);
    // another source's valid value moved under this name is refused too
    jar.values.set(name, jar.values.get(CAUSAL_HIGHWATER_SOURCE_COOKIES["analytics.insights"])!);
    expect(await readCausalHighwater(USER)).toEqual([{ stream: "analytics.insights", streamSequence: 8 }]);
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 2 });
    expect(await readCausalHighwater(USER)).toEqual([
      { stream: "planner.days", streamSequence: 2 },
      { stream: "analytics.insights", streamSequence: 8 },
    ]);
  });

  it("a command that emitted nothing (no token) writes nothing", async () => {
    await recordCausalWrite(USER, undefined);
    expect(jar.sets).toEqual([]);
  });

  it("a tampered or foreign cookie is never merged: it is replaced by the new token alone", async () => {
    jar.values.set(CAUSAL_HIGHWATER_LEGACY_COOKIE, signCausalHighwater([{ stream: "assessment.exams", streamSequence: 40 }], { ...opts, userId: OTHER, nowMs: Date.now() })!);
    expect(await readCausalHighwater(USER)).toEqual([]);
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 1 });
    expect(await readCausalHighwater(USER)).toEqual([{ stream: "planner.days", streamSequence: 1 }]);
  });

  it("disabled (production without a usable secret): writes nothing, reads empty, warns once with the variable NAME only", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CAUSAL_HIGHWATER_SECRET", "");
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 1 });
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 2 });
    expect(jar.sets).toEqual([]);
    expect(await readCausalHighwater(USER)).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0][0]);
    expect(line).toContain("CAUSAL_HIGHWATER_SECRET");
    expect(line).not.toContain(USER);
  });

  /**
   * Runs two requests that both CAME with the cookie state `start` (two tabs writing at the same moment) and leaves the
   * jar in the state the browser ends with when `last` lands last: each response's Set-Cookies apply per name, in order.
   */
  async function concurrent(
    start: ReadonlyMap<string, string>,
    a: CausalWriteToken,
    b: CausalWriteToken,
    last: "a" | "b",
  ): Promise<void> {
    const responseOf = async (token: CausalWriteToken): Promise<Array<[string, string]>> => {
      jar.values.clear();
      for (const [k, v] of start) jar.values.set(k, v);
      const from = jar.sets.length;
      await recordCausalWrite(USER, token);
      return jar.sets.slice(from).map((c): [string, string] => [c.name, c.value]);
    };
    const responseA = await responseOf(a);
    const responseB = await responseOf(b);
    const browser = new Map(start);
    for (const [name, value] of last === "b" ? [...responseA, ...responseB] : [...responseB, ...responseA]) browser.set(name, value);
    jar.values.clear();
    for (const [k, v] of browser) jar.values.set(k, v);
  }

  it("two tabs writing DIFFERENT sources at the same moment: both entries survive, whichever response lands last", async () => {
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 10 });
    const c0 = new Map(jar.values);
    for (const last of ["a", "b"] as const) {
      await concurrent(c0, { stream: "planner.days", streamSequence: 11 }, { stream: "analytics.insights", streamSequence: 7 }, last);
      expect(await readCausalHighwater(USER), last).toEqual([
        { stream: "planner.days", streamSequence: 11 },
        { stream: "analytics.insights", streamSequence: 7 },
      ]);
    }
  });

  it("known limit (W4-R, documented): two tabs writing the SAME source at the same moment keep the last Set-Cookie", async () => {
    // Only this race remains: both requests merge into the same source cookie they CAME with and the browser keeps the
    // last response's value of that one name. The other sources are untouched; the lost higher sequence only means that
    // tile may show the projection until it catches up (never a wrong command, never a security effect).
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 10 });
    await recordCausalWrite(USER, { stream: "assessment.exams", streamSequence: 3 });
    const c0 = new Map(jar.values);
    await concurrent(c0, { stream: "planner.days", streamSequence: 12 }, { stream: "planner.days", streamSequence: 11 }, "b");
    expect(await readCausalHighwater(USER)).toEqual([
      { stream: "planner.days", streamSequence: 11 }, // A's 12 is lost
      { stream: "assessment.exams", streamSequence: 3 },
    ]);
    // Sequential requests (one tab: each carries the previous response's cookie) never lose an entry.
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 12 });
    expect(await readCausalHighwater(USER)).toEqual([
      { stream: "planner.days", streamSequence: 12 },
      { stream: "assessment.exams", streamSequence: 3 },
    ]);
  });

  it("legacy single cookie: read and merged (per source the max), folded into each written source, expired once superseded", async () => {
    const legacy = signCausalHighwater(
      [
        { stream: "planner.days", streamSequence: 9 },
        { stream: "assessment.exams", streamSequence: 4 },
      ],
      { ...opts, nowMs: Date.now() },
    )!;
    jar.values.set(CAUSAL_HIGHWATER_LEGACY_COOKIE, legacy);
    expect(await readCausalHighwater(USER)).toEqual([
      { stream: "planner.days", streamSequence: 9 },
      { stream: "assessment.exams", streamSequence: 4 },
    ]);

    // a LOWER token keeps the legacy max for its source; the legacy cookie still carries exams, so it stays
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 2 });
    expect(jar.sets.map((c) => c.name)).toEqual([CAUSAL_HIGHWATER_SOURCE_COOKIES["planner.days"]]);
    expect(
      verifyCausalSourceEntry("planner.days", jar.values.get(CAUSAL_HIGHWATER_SOURCE_COOKIES["planner.days"]), { ...opts, nowMs: Date.now() }),
    ).toEqual({ stream: "planner.days", streamSequence: 9 });
    expect(jar.values.get(CAUSAL_HIGHWATER_LEGACY_COOKIE)).toBe(legacy);
    // a per-source entry above the legacy one wins on read
    await recordCausalWrite(USER, { stream: "planner.days", streamSequence: 15 });
    expect(await readCausalHighwater(USER)).toEqual([
      { stream: "planner.days", streamSequence: 15 },
      { stream: "assessment.exams", streamSequence: 4 },
    ]);

    // the write that covers the last legacy entry supersedes it: the legacy cookie is expired (empty value, maxAge 0)
    await recordCausalWrite(USER, { stream: "assessment.exams", streamSequence: 1 });
    const expired = jar.sets.at(-1)!;
    expect(expired.name).toBe(CAUSAL_HIGHWATER_LEGACY_COOKIE);
    expect(expired.value).toBe("");
    expect(expired.options).toEqual({ httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 0 });
    expect(await readCausalHighwater(USER)).toEqual([
      { stream: "planner.days", streamSequence: 15 },
      { stream: "assessment.exams", streamSequence: 4 },
    ]);
  });

  it("an invalid legacy cookie carries nothing: it is expired by the next write", async () => {
    jar.values.set(CAUSAL_HIGHWATER_LEGACY_COOKIE, "v1.garbage");
    expect(await readCausalHighwater(USER)).toEqual([]);
    await recordCausalWrite(USER, { stream: "progress.study_sessions", streamSequence: 1 });
    expect(jar.sets.map((c) => [c.name, c.options.maxAge])).toEqual([
      [CAUSAL_HIGHWATER_SOURCE_COOKIES["progress.study_sessions"], CAUSAL_HIGHWATER_TTL_SECONDS],
      [CAUSAL_HIGHWATER_LEGACY_COOKIE, 0],
    ]);
    expect(await readCausalHighwater(USER)).toEqual([{ stream: "progress.study_sessions", streamSequence: 1 }]);
  });

  it("size: all five source cookies at their largest stay within their bound each", async () => {
    for (const stream of LEARNER_HOME_SOURCE_NAMES) await recordCausalWrite(USER, { stream, streamSequence: Number.MAX_SAFE_INTEGER });
    expect(jar.sets).toHaveLength(5);
    for (const set of jar.sets) expect(set.value.length).toBeLessThanOrEqual(CAUSAL_HIGHWATER_MAX_SOURCE_COOKIE_LENGTH);
    expect(await readCausalHighwater(USER)).toEqual(
      LEARNER_HOME_SOURCE_NAMES.map((stream) => ({ stream, streamSequence: Number.MAX_SAFE_INTEGER })),
    );
  });

  it("never throws: a cookie jar that throws (outside a request, or read-only) is swallowed", async () => {
    jar.broken = true;
    await expect(recordCausalWrite(USER, { stream: "planner.days", streamSequence: 1 })).resolves.toBeUndefined();
    await expect(readCausalHighwater(USER)).resolves.toEqual([]);
  });
});
