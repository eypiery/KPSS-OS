/**
 * W6-A (WAVE6_EXECUTION_BRIEF §4 "W6-A", commit 1) — the legacy content-api output golden.
 *
 * The fixture `fixtures/w6-legacy-delivery-output.rev-c46701e1.json` was captured from the UNMODIFIED content-api (R1)
 * by the shared capture function (`support/legacy-output.ts`). This file proves, at HEAD and — unchanged — after W6-D's
 * static → generation switch, that the normalized live output equals the fixture, and pins the one documented
 * normalization (`LEGACY_NORMALIZATION`, exactly the three C11 rules).
 *
 * Regeneration only with `W6_REGENERATE_GOLDEN=1 npx tsx scripts/content-delivery/capture-legacy-output.ts --write`.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { getCatalog, getContentVersion, getPlayableLessons, getQuestionPool } from "@kpss/study-content";
import { createContentApp } from "../app.js";
import {
  GOLDEN_APP_CONFIG,
  GOLDEN_UNKNOWN_SUBJECT,
  GOLDEN_UNKNOWN_TOPIC,
  LEGACY_NORMALIZATION,
  LEGACY_OUTPUT_FIXTURE,
  LEGACY_OUTPUT_REVISION,
  captureLegacyOutput,
  diffLegacyOutput,
  normalizeLegacyBody,
  parseLegacyOutput,
  sha256OfCanonical,
  type LegacyOutputCapture,
} from "./support/legacy-output.js";
import { keCanonicalJson } from "@kpss/contracts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

/** The public-route key ban of `content-api.test.ts` test 13 (answer material of the study pool), verbatim. */
const FORBIDDEN_PUBLIC_KEY =
  /^(answer.*|correct.*|is_?correct|challenge.*|why_?wrong|options?|distractors?|explanation.*|prompt|rubric.*|solution.*|grading.*|items?)$/i;

function scan(node: unknown, where = "$", acc: { keys: string[]; strings: Array<[string, string]> } = { keys: [], strings: [] }) {
  if (Array.isArray(node)) node.forEach((child, i) => scan(child, `${where}[${i}]`, acc));
  else if (node && typeof node === "object") {
    for (const [k, child] of Object.entries(node)) {
      if (FORBIDDEN_PUBLIC_KEY.test(k)) acc.keys.push(`${where}.${k}`);
      scan(child, `${where}.${k}`, acc);
    }
  } else if (typeof node === "string") acc.strings.push([where, node]);
  return acc;
}

let fixture: LegacyOutputCapture;
let fixtureText: string;

beforeAll(async () => {
  fixtureText = await readFile(path.join(REPO_ROOT, LEGACY_OUTPUT_FIXTURE), "utf8");
  fixture = parseLegacyOutput(fixtureText);
});

describe("W6-A LEGACY_NORMALIZATION — exactly the three C11 rules", () => {
  it("pins the exact rule set: three path rules plus the non-2xx envelope rule", () => {
    expect(LEGACY_NORMALIZATION.dropRules.map((r) => r.id)).toEqual([
      "/v1/meta $.uptimeSeconds",
      "/v1/meta $.contentVersion.generationId",
      "/v1/content/version $.generationId",
    ]);
    expect(LEGACY_NORMALIZATION.nonSuccessEnvelope.drop).toEqual(["timestamp", "requestId"]);
    expect(LEGACY_NORMALIZATION.nonSuccessEnvelope.keep).toEqual([
      "success",
      "error.code",
      "error.message",
      "error.statusCode",
      "error.details",
    ]);
    expect(fixture.normalization).toEqual([
      "/v1/meta $.uptimeSeconds",
      "/v1/meta $.contentVersion.generationId",
      "/v1/content/version $.generationId",
      "non-2xx $.error.timestamp $.error.requestId",
    ]);
  });

  it("drops generationId ONLY at its two exact paths — a top-level generationId on /v1/meta survives and fails parity", () => {
    const meta = {
      service: "s",
      uptimeSeconds: 12,
      generationId: "g1-aaaaaaaaaaaa",
      contentVersion: { version: "1.0.0", revision: "rev-x", generationId: "g1-aaaaaaaaaaaa" },
    };
    expect(normalizeLegacyBody("/v1/meta", 200, meta)).toEqual({
      service: "s",
      generationId: "g1-aaaaaaaaaaaa",
      contentVersion: { version: "1.0.0", revision: "rev-x" },
    });
    expect(meta.uptimeSeconds).toBe(12); // input never mutated
    expect(normalizeLegacyBody("/v1/content/version", 200, { revision: "rev-x", generationId: "g0-x" })).toEqual({ revision: "rev-x" });
    // a generationId at any other path or route is kept
    expect(normalizeLegacyBody("/v1/content/catalog", 200, { generationId: "g0-x" })).toEqual({ generationId: "g0-x" });
    expect(normalizeLegacyBody("/v1/content/version", 200, { nested: { generationId: "g0-x" } })).toEqual({ nested: { generationId: "g0-x" } });
    expect(normalizeLegacyBody("/v1/meta/", 200, { uptimeSeconds: 1 })).toEqual({ uptimeSeconds: 1 }); // exact path only
    // uptimeSeconds is dropped on /v1/meta only
    expect(normalizeLegacyBody("/v1/content/version", 200, { uptimeSeconds: 3 })).toEqual({ uptimeSeconds: 3 });
    const withTopLevel = sha256OfCanonical(normalizeLegacyBody("/v1/meta", 200, meta));
    const without = sha256OfCanonical(normalizeLegacyBody("/v1/meta", 200, { ...meta, generationId: undefined }));
    expect(withTopLevel).not.toBe(without);
  });

  it("non-2xx envelope: timestamp/requestId dropped, code/message/statusCode/details/success kept; 2xx bodies untouched", () => {
    const err = (code: string, requestId: string, timestamp: string) => ({
      success: false,
      error: { code, message: "Konu bulunamadı: x", statusCode: 404, details: [{ message: "d" }], requestId, timestamp },
    });
    const a = normalizeLegacyBody("/v1/topics/x", 404, err("NOT_FOUND", "req-1", "2026-01-01T00:00:00.000Z"));
    const b = normalizeLegacyBody("/v1/topics/x", 404, err("NOT_FOUND", "req-2", "2027-06-06T12:00:00.000Z"));
    expect(keCanonicalJson(a)).toBe(keCanonicalJson(b));
    expect(a).toEqual({ success: false, error: { code: "NOT_FOUND", message: "Konu bulunamadı: x", statusCode: 404, details: [{ message: "d" }] } });
    const changed = normalizeLegacyBody("/v1/topics/x", 404, err("BAD_REQUEST", "req-1", "2026-01-01T00:00:00.000Z"));
    expect(keCanonicalJson(changed)).not.toBe(keCanonicalJson(a));
    // a 2xx body that happens to carry an `error` member is not touched
    const ok = { error: { timestamp: "t", requestId: "r" } };
    expect(normalizeLegacyBody("/v1/subjects", 200, ok)).toEqual(ok);
  });

  it("two live captures of the same error case with a different x-request-id and clock normalize to identical bytes", async () => {
    const app = createContentApp({ config: { ...GOLDEN_APP_CONFIG } });
    try {
      const { port } = await app.server.listen(0, "127.0.0.1");
      const base = `http://127.0.0.1:${port}`;
      const bodies: unknown[] = [];
      for (const [i, p] of [[1, "/v1/w6-golden-unmatched-route"], [2, "/v1/w6-golden-unmatched-route"]] as const) {
        const res = await fetch(`${base}${p}`, { headers: { "x-request-id": `w6-golden-request-${i}` } });
        expect(res.status).toBe(404);
        const raw = (await res.json()) as { error: { requestId?: string; timestamp?: string } };
        expect(raw.error.requestId).toBe(`w6-golden-request-${i}`); // the raw bodies DO differ
        expect(typeof raw.error.timestamp).toBe("string");
        bodies.push(normalizeLegacyBody(p, res.status, raw));
        await new Promise((r) => setTimeout(r, 5));
      }
      expect(keCanonicalJson(bodies[0])).toBe(keCanonicalJson(bodies[1]));
    } finally {
      await app.close();
    }
  });
});

describe("W6-A legacy output golden (fixture ≡ normalized live app output)", () => {
  let live: LegacyOutputCapture;

  beforeAll(async () => {
    live = await captureLegacyOutput();
  }, 120_000);

  it("the normalized live output of the content-api equals the committed fixture, byte for byte", () => {
    expect(diffLegacyOutput(fixture, live)).toEqual([]);
  });

  it("fixture revision is rev-c46701e1 and equals the study-content revision", () => {
    expect(fixture.revision).toBe(LEGACY_OUTPUT_REVISION);
    expect(getContentVersion().revision).toBe(LEGACY_OUTPUT_REVISION);
    expect(LEGACY_OUTPUT_FIXTURE.endsWith(`.${LEGACY_OUTPUT_REVISION}.json`)).toBe(true);
  });

  it("non-vacuity: /v1/meta names the fixed golden config in both the fixture and the live capture", () => {
    for (const capture of [fixture, live]) {
      const meta = capture.public.find((c) => c.path === "/v1/meta");
      expect(meta?.status).toBe(200);
      const body = meta!.body as { environment: string; service: string; uptimeSeconds?: number };
      expect(body.environment).toBe("w6-golden");
      expect(body.service).toBe("kpss-content-api");
      expect(body.uptimeSeconds).toBeUndefined();
      expect(capture.config).toEqual({ serviceName: "kpss-content-api", environment: "w6-golden" });
    }
  });

  it("covers every public path: 4 + 5 subject listings + 64 topics, all 200; three 404 samples", () => {
    const lessons = getPlayableLessons();
    const subjects = getCatalog().subjects;
    expect(fixture.public.length).toBe(4 + subjects.length + lessons.length);
    expect(subjects.length).toBe(5);
    expect(lessons.length).toBe(64);
    expect(fixture.public.every((c) => c.status === 200)).toBe(true);
    expect(new Set(fixture.public.filter((c) => c.route === "GET /v1/topics/:slug").map((c) => c.path))).toEqual(
      new Set(lessons.map((l) => `/v1/topics/${encodeURIComponent(l.topicSlug)}`)),
    );
    expect(fixture.notFound.map((c) => [c.path, c.status])).toEqual([
      [`/v1/subjects/${GOLDEN_UNKNOWN_SUBJECT}/topics`, 404],
      [`/v1/topics/${GOLDEN_UNKNOWN_TOPIC}`, 404],
      ["/v1/w6-golden-unmatched-route", 404],
    ]);
    // every stored body hashes to its recorded digest
    for (const c of [...fixture.public, ...fixture.notFound]) expect(sha256OfCanonical(c.body), c.path).toBe(c.sha256);
  });

  it("internal-game matrix: one 2xx digest per scope with ≥ 1 pool item (derived independently), exact non-2xx set, no 401/403", () => {
    const pool = getQuestionPool();
    const catalog = getCatalog();
    const expectedOk = new Set<string>();
    const expectedBad = new Set<string>(["unknown-subject", "unknown-topic"]);
    if (pool.length > 0) expectedOk.add("karisik");
    for (const s of catalog.subjects) {
      (pool.some((i) => i.subjectSlug === s.slug) ? expectedOk : expectedBad).add(`ders:${s.slug}`);
      for (const t of s.topics) {
        (pool.some((i) => i.topicSlug === t.slug) ? expectedOk : expectedBad).add(`konu:${s.slug}/${t.slug}`);
      }
    }
    // measured at 8ea2a4d / 970f06c: 1 karisik + 4 subjects + 62 topics = 67 2xx; vatandaslik + 2 topics + 2 unknown = 5 non-2xx
    expect(expectedOk.size).toBe(67);
    expect(expectedBad.size).toBe(5);

    const ok = fixture.internalGame.filter((c) => c.status >= 200 && c.status <= 299);
    const bad = fixture.internalGame.filter((c) => c.status < 200 || c.status > 299);
    expect(new Set(ok.map((c) => c.caseId))).toEqual(expectedOk);
    expect(ok.length).toBe(expectedOk.size);
    expect(new Set(bad.map((c) => c.caseId))).toEqual(expectedBad);
    expect(fixture.internalGame.filter((c) => c.status === 401 || c.status === 403)).toEqual([]);
    expect(live.internalGame.filter((c) => c.status === 401 || c.status === 403)).toEqual([]);
    // 2xx = digest only (no answer material committed); non-2xx = full normalized error envelope
    for (const c of ok) expect(c.body, c.caseId).toBeUndefined();
    for (const c of bad) {
      expect(c.status, c.caseId).toBe(400);
      const body = c.body as { success: boolean; error: Record<string, unknown> };
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("BAD_REQUEST");
      expect(Object.keys(body.error).sort()).toEqual(["code", "message", "statusCode"]);
      expect(sha256OfCanonical(c.body)).toBe(c.sha256);
    }
    // the scope-label fallbacks W6-D must reproduce from the g0 catalog artifact
    const message = (id: string) => (bad.find((c) => c.caseId === id)!.body as { error: { message: string } }).error.message;
    expect(message("unknown-subject")).toBe("Bu kapsamda yeterli soru bulunamadı: Karışık");
    expect(message("unknown-topic")).toBe("Bu kapsamda yeterli soru bulunamadı: Matematik");
  });

  it("the public section and the 404 samples pass the content-api.test.ts forbidden-key scan and carry no answer value", () => {
    const pool = getQuestionPool();
    const lessons = getPlayableLessons();
    const secretValues = new Set<string>();
    for (const l of lessons) {
      for (const s of l.sections) {
        if (s.challenge) {
          secretValues.add(s.challenge.answer);
          secretValues.add(s.challenge.question);
        }
        if (s.whyWrong) secretValues.add(s.whyWrong);
      }
    }
    for (const item of pool) {
      secretValues.add(item.correct);
      secretValues.add(item.prompt);
      if (item.explanation.kind === "hata") secretValues.add(item.explanation.text);
    }
    for (const c of [...fixture.public, ...fixture.notFound]) {
      const { keys, strings } = scan(c.body);
      expect(keys, `${c.path} forbidden keys`).toEqual([]);
      for (const [where, value] of strings) expect(secretValues.has(value), `${c.path} ${where}`).toBe(false);
    }
    // the internal-game section holds no body for any 2xx case, so no option / correctIndex / explanation key at all
    const gameScan = scan(fixture.internalGame.map((c) => c.body ?? null));
    expect(gameScan.keys).toEqual([]);
  });

  it("grep of every pool `correct` text over the fixture: no string value equals one; the only substring hit is the one pre-existing public rule text", () => {
    const pool = getQuestionPool();
    const strings = scan(JSON.parse(fixtureText)).strings.map(([, v]) => v);
    const exact = pool.filter((i) => strings.includes(i.correct)).map((i) => i.correct);
    expect(exact).toEqual([]);
    // substring grep (JSON-escaped, over the raw fixture text). Measured at 970f06c: exactly one hit — the MAT section
    // `rule` "ⁿ√(aᵐ) = a^(m/n) — … √a = a^(1/2)." served publicly by /v1/topics/:slug at HEAD already contains the
    // challenge answer "a^(1/2)." (pre-existing corpus property, recorded as a finding; never answer material added
    // by the golden). Any other hit fails.
    const hits = pool.filter((i) => fixtureText.includes(JSON.stringify(i.correct).slice(1, -1))).map((i) => i.correct);
    expect([...new Set(hits)]).toEqual(["a^(1/2)."]);
    const holders = fixture.public.filter((c) => keCanonicalJson(c.body).includes("a^(1/2).")).map((c) => c.path);
    expect(holders.every((p) => p.startsWith("/v1/topics/MAT-"))).toBe(true);
    expect(holders.length).toBe(1);
  });
});
