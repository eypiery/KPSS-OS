/**
 * W9-L (WAVE9_EXECUTION_BRIEF §4 "W9-L") — the legacy exams-api golden and the frozen Wave 9 fixtures.
 *
 * The golden `fixtures/w9-legacy-output-golden.json` was captured from the UNMODIFIED exams-api by the shared capture
 * (`support/w9-legacy-capture.ts`) over the import-based seed `fixtures/w9-legacy-seed.v1.json`. This file proves:
 *   - the seed meets the W9-L content rules and the strict reader bites;
 *   - two consecutive captures are byte-equal and equal the committed golden; no run-dependent value is left (every id,
 *     timestamp and stream sequence comes from the seed; the pinned clock is the only clock input and reaches exactly
 *     `/export $.exportedAt`);
 *   - the T7 record hashes, the net fixtures and the grading fixtures equal what their oracles produce now (drift guard;
 *     `scripts/assessment/generate-w9-fixtures.ts --check` is the CLI form);
 *   - the TS re-statement of the QB option shuffle matches vectors computed once on JDK 21 (`java.util.Random`).
 *
 * Regeneration only with `W9_REGENERATE_FIXTURES=1 npx tsx scripts/assessment/generate-w9-fixtures.ts --write`.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { calculateNet as coreCalculateNet } from "../../../../src/domain/net";
import { calculateNet as examsApiCalculateNet } from "../domain/net-calculator.js";
import {
  W9JavaRandom,
  W9_ALTERNATE_CLOCK,
  W9_ATTEMPT_SPECS,
  W9_CORE_NET_COPY,
  W9_EXAMS_NET_COPY,
  W9_GOLDEN_CLOCK,
  W9_GOLDEN_FIXTURE,
  W9_GRADING_FIXTURE,
  W9_HASHES_FIXTURE,
  W9_NET_FIXTURE,
  W9_POOL_RESOURCE,
  W9_SEED_FIXTURE,
  W9SeedError,
  buildW9GradingFixtures,
  buildW9HistoricalRecordHashes,
  buildW9NetFixtures,
  captureW9LegacyGolden,
  diffW9Goldens,
  normalizeW9Body,
  parseW9Pool,
  parseW9Seed,
  serializeW9Json,
  w9BaselineOptionOrder,
  w9HistoricalRecord,
  w9HistoricalRecordHash,
  w9IsDoubleEncoded,
  w9LiveSeedExams,
  withW9FixedClock,
  type W9GoldenCapture,
  type W9LegacyGolden,
  type W9Seed,
  type W9SeedImport,
} from "./support/w9-legacy-capture.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const readRepo = (repoPath: string) => readFile(path.join(REPO_ROOT, repoPath), "utf8");

let seedText: string;
let seed: W9Seed;

beforeAll(async () => {
  seedText = await readRepo(W9_SEED_FIXTURE);
  seed = parseW9Seed(seedText);
});

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const TIMESTAMP_RE = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z/g;

function stringsOf(node: unknown, acc: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((n) => stringsOf(n, acc));
  else if (node && typeof node === "object") Object.values(node).forEach((n) => stringsOf(n, acc));
  else if (typeof node === "string") acc.push(node);
  return acc;
}

function seedIds(s: W9Seed): Set<string> {
  const ids = new Set<string>();
  for (const u of s.users) {
    ids.add(u.userId);
    for (const e of u.import?.exams ?? []) ids.add(e.id);
    for (const r of u.import?.examSubjectResults ?? []) [r.id, r.subjectId].forEach((v) => ids.add(v));
    for (const r of u.import?.examTopicResults ?? []) [r.id, r.topicId].forEach((v) => ids.add(v));
  }
  return ids;
}

function seedTimestamps(s: W9Seed): Set<string> {
  const out = new Set<string>();
  const add = (t: string) => {
    out.add(t); // the T7 6-digit form (SQL-formatted routes)
    out.add(`${t.slice(0, 23)}Z`); // JS Date toISOString (millisecond routes)
  };
  for (const u of s.users) {
    for (const e of u.import?.exams ?? []) [e.createdAt, e.updatedAt].forEach(add);
    for (const r of u.import?.examSubjectResults ?? []) [r.createdAt, r.updatedAt].forEach(add);
    for (const r of u.import?.examTopicResults ?? []) [r.createdAt, r.updatedAt].forEach(add);
  }
  return out;
}

function withImport(s: W9Seed, userIndex: number, change: (imp: W9SeedImport) => W9SeedImport): W9Seed {
  return { ...s, users: s.users.map((u, i) => (i === userIndex && u.import ? { ...u, import: change(u.import) } : u)) };
}

// ---------------------------------------------------------------------------------------------------------------------

describe("W9-L seed — content rules (import-based, fixed ids and timestamps)", () => {
  it("has >= 3 users, every legacy type, an all-deleted user and a user who never had exams", () => {
    expect(seed.users.length).toBeGreaterThanOrEqual(3);
    const types = new Set(seed.users.flatMap((u) => (u.import?.exams ?? []).map((e) => e.type)));
    expect([...types].sort()).toEqual(["genel_deneme", "gk_brans", "gy_brans", "konu_denemesi"]);

    const deleted = new Set(seed.deletions.map((d) => d.examId));
    const allDeleted = seed.users.filter((u) => u.import && u.import.exams.length > 0 && u.import.exams.every((e) => deleted.has(e.id)));
    expect(allDeleted.map((u) => u.label)).toEqual(["all-exams-deleted"]);
    expect(seed.deletions.every((d) => d.userId === allDeleted[0]!.userId)).toBe(true);
    expect(seed.users.filter((u) => u.import === null).map((u) => u.label)).toEqual(["never-had-exams"]);
  });

  it("one user has >= 4 genel_deneme per subject and a same-date AND same-createdAt pair (the tie)", () => {
    const user = seed.users.find((u) => u.label === "trend-and-tie")!;
    const genel = user.import!.exams.filter((e) => e.type === "genel_deneme");
    const subjects = new Set(user.import!.examSubjectResults.map((s) => s.subjectId));
    for (const subjectId of subjects) {
      const n = genel.filter((e) => user.import!.examSubjectResults.some((s) => s.examId === e.id && s.subjectId === subjectId)).length;
      expect(n, subjectId).toBeGreaterThanOrEqual(4);
    }
    const ties = genel.filter((a) => genel.some((b) => b.id !== a.id && b.date === a.date && b.createdAt === a.createdAt));
    expect(ties.length).toBe(2);
    expect(ties[0]!.id).not.toBe(ties[1]!.id);
  });

  it("nullable fields appear as null, \"\" and set; at least one timestamp has non-zero microseconds", () => {
    const exams = seed.users.flatMap((u) => u.import?.exams ?? []);
    for (const field of ["publisher", "note"] as const) {
      expect(exams.some((e) => e[field] === null), `${field} null`).toBe(true);
      expect(exams.some((e) => e[field] === ""), `${field} ""`).toBe(true);
      expect(exams.some((e) => typeof e[field] === "string" && e[field]!.length > 0), `${field} set`).toBe(true);
    }
    expect(exams.some((e) => e.durationMin === null)).toBe(true);
    expect(exams.some((e) => e.durationMin !== null)).toBe(true);
    expect(exams.some((e) => !e.createdAt.endsWith("000Z"))).toBe(true);
  });

  it("is real UTF-8: genuine Turkish text and a decomposed \u00d6 (U+004F U+0308) that NFC would change, kept verbatim", () => {
    const names = seed.users.flatMap((u) => (u.import?.exams ?? []).map((e) => e.name));
    const decomposed = names.filter((n) => n.includes("O\u0308"));
    expect(decomposed).toEqual(["O\u0308n De\u011ferlendirme \u0130nk\u0131l\u00e2p"]);
    expect(decomposed[0]!.normalize("NFC")).not.toBe(decomposed[0]);
    expect(decomposed[0]!.normalize("NFC").startsWith("\u00d6n")).toBe(true);
    expect(seedText.includes("Yay\u0131nevi \u015e")).toBe(true);
    expect(seedText.includes("Bran\u015f")).toBe(true);
    expect(/[\u0080-\u009f\ufffd]/.test(seedText)).toBe(false);
    for (const s of stringsOf(JSON.parse(seedText))) expect(w9IsDoubleEncoded(s), s).toBe(false);
  });

  it("the double-encoding detector flags mojibake and never genuine Turkish text", () => {
    const mojibake = (s: string) => Buffer.from(s, "utf8").toString("latin1");
    expect(w9IsDoubleEncoded(mojibake("Yay\u0131nevi"))).toBe(true);
    expect(w9IsDoubleEncoded("Yay\u00c4\u00b1nevi")).toBe(true);
    expect(w9IsDoubleEncoded("O\u00cc\u02c6n")).toBe(true); // U+0308 (CC 88) read as CP1252
    expect(w9IsDoubleEncoded("WAVE9 \u00c2\u00a74")).toBe(true);
    for (const genuine of ["Yay\u0131nevi \u015e", "\u00d6n", "O\u0308n", "\u00a74", "caf\u00e9", "ASCII only", ""]) {
      expect(w9IsDoubleEncoded(genuine), genuine).toBe(false);
    }
  });

  it("the strict reader refuses values the import would rewrite or lose, unknown members and repeated ids", () => {
    const raw = JSON.parse(seedText) as { users: Array<{ import: { exams: Array<Record<string, unknown>>; examSubjectResults: Array<Record<string, unknown>> } | null }> };
    const mutate = (fn: (r: typeof raw) => void) => {
      const copy = JSON.parse(seedText) as typeof raw;
      fn(copy);
      return () => parseW9Seed(JSON.stringify(copy));
    };
    expect(mutate((r) => (r.users[0]!.import!.exams[0]!.name = "Genel Deneme 1 "))).toThrow(W9SeedError); // trimmed by the import
    expect(mutate((r) => (r.users[0]!.import!.exams[0]!.updatedAt = "2026-06-07T08:00:00.000001Z"))).toThrow(/millisecond/);
    expect(mutate((r) => (r.users[0]!.import!.exams[0]!.createdAt = "2026-06-07T08:00:00Z"))).toThrow(/T7 timestamp/);
    expect(mutate((r) => (r.users[0]!.import!.exams[0]!.net = 1))).toThrow(/exactly the members/);
    expect(mutate((r) => (r.users[0]!.import!.examSubjectResults[1]!.id = r.users[0]!.import!.examSubjectResults[0]!.id))).toThrow(/repeats id/);
    expect(mutate((r) => delete r.users[0]!.import!.exams[0]!.publisher)).toThrow(/exactly the members/);
    expect(mutate((r) => (r.users[0]!.import!.exams[0]!.name = "Yay\u00c4\u00b1nevi"))).toThrow(/double-encoded/);
    expect(mutate((r) => (r.users[0]!.import!.exams[0]!.publisher = "Yay\u0131nevi \u00c5\u009e"))).toThrow(/C1 control/);
    expect(() => parseW9Seed(seedText)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------------------------------------------------

describe("W9-L golden — unmodified exams-api over the seed (PGlite, pinned clock)", () => {
  let committedText: string;
  let first: W9LegacyGolden;
  let second: W9LegacyGolden;
  let alternate: W9LegacyGolden;
  const byId = (g: W9LegacyGolden, id: string): W9GoldenCapture => {
    const c = g.captures.find((x) => x.id === id);
    if (!c) throw new Error(`no capture ${id}`);
    return c;
  };

  beforeAll(async () => {
    committedText = await readRepo(W9_GOLDEN_FIXTURE);
    first = await captureW9LegacyGolden(seed);
    second = await captureW9LegacyGolden(seed);
    alternate = await captureW9LegacyGolden(seed, { clock: W9_ALTERNATE_CLOCK });
  }, 240_000);

  it("two consecutive captures are byte-equal, and equal the committed golden", () => {
    expect(serializeW9Json(second)).toBe(serializeW9Json(first));
    expect(diffW9Goldens(JSON.parse(committedText), first)).toEqual([]);
    expect(serializeW9Json(first)).toBe(committedText);
  });

  it("seeding used only PUT /v1/exams/import and the deletion script (no POST, so no generated id or NOW())", () => {
    expect(first.seeding.map((s) => `${s.method} ${s.status}`)).toEqual([
      ...seed.users.filter((u) => u.import !== null).map(() => "PUT 200"),
      ...seed.deletions.map(() => "DELETE 200"),
    ]);
    expect(first.seeding.every((s) => s.method !== "POST")).toBe(true);
  });

  it("the pinned clock reaches exactly /export $.exportedAt — nothing else in the output depends on it", () => {
    const diffs = diffW9Goldens(first, alternate);
    const exportIndexes = first.captures.flatMap((c, i) => (c.path === "/v1/exams/export" ? [i] : []));
    expect(exportIndexes.length).toBe(seed.users.length);
    expect(diffs.sort()).toEqual(
      [
        `$.clock.instant: ${JSON.stringify(W9_GOLDEN_CLOCK)} != ${JSON.stringify(W9_ALTERNATE_CLOCK)}`,
        ...exportIndexes.map((i) => `$.captures[${i}].body.exportedAt: ${JSON.stringify(W9_GOLDEN_CLOCK)} != ${JSON.stringify(W9_ALTERNATE_CLOCK)}`),
      ].sort(),
    );
  });

  it("no run-dependent value: every UUID and timestamp in the outputs comes from the seed (or the pinned clock)", () => {
    const ids = seedIds(seed);
    const timestamps = seedTimestamps(seed);
    const strangers: string[] = [];
    for (const c of first.captures) {
      for (const s of stringsOf(c.body)) {
        for (const m of s.match(UUID_RE) ?? []) if (!ids.has(m)) strangers.push(`${c.id}: ${m}`);
        for (const m of s.match(TIMESTAMP_RE) ?? []) if (!timestamps.has(m) && m !== W9_GOLDEN_CLOCK) strangers.push(`${c.id}: ${m}`);
      }
      // snapshot cursors are base64url JSON of seed values only
      const cursor = (c.body as { nextCursor?: string | null } | undefined)?.nextCursor;
      if (typeof cursor === "string") {
        const decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as { u: string; c: string; e: string };
        expect(ids.has(decoded.u) && ids.has(decoded.e) && timestamps.has(decoded.c), c.id).toBe(true);
      }
    }
    expect(strangers).toEqual([]);
  });

  it("normalization is the non-2xx requestId/timestamp rule only; 2xx bodies are untouched", () => {
    expect(first.normalization).toEqual(["non-2xx $.error.requestId $.error.timestamp"]);
    const raw = { success: false, error: { code: "NOT_FOUND", message: "m", statusCode: 404, requestId: "r1", timestamp: "2026-01-01T00:00:00.000Z" } };
    expect(normalizeW9Body(404, raw)).toEqual({ success: false, error: { code: "NOT_FOUND", message: "m", statusCode: 404 } });
    expect(raw.error.requestId).toBe("r1"); // input never mutated
    const ok = { error: { requestId: "r", timestamp: "t" } };
    expect(normalizeW9Body(200, ok)).toEqual(ok);
    for (const c of first.captures.filter((x) => x.status >= 400)) {
      expect(Object.keys((c.body as { error: object }).error).sort(), c.id).toEqual(["code", "message", "statusCode"]);
    }
  });

  it("covers every route for every seed user, the deleted and never-had-exams users, and a foreign-exam probe", () => {
    seed.users.forEach((u, i) => {
      const tag = `u${i + 1}`;
      for (const suffix of ["list", "list page", "export", "trend-inputs", "ai-context", "ai-context limit 50", "snapshot", "snapshot limit 2 page 1"]) {
        expect(byId(first, `${tag} ${suffix}`).status, `${tag} ${suffix}`).toBe(200);
      }
      for (const e of u.import?.exams ?? []) {
        const expected = seed.deletions.some((d) => d.examId === e.id) ? 404 : 200;
        expect(byId(first, `${tag} by-id ${e.id}`).status).toBe(expected);
      }
    });
    expect(first.captures.filter((c) => c.id.includes("foreign")).map((c) => c.status)).toEqual([404]);

    // all-deleted user: no exams anywhere, but the stream kept its watermark (2 imported + 2 tombstones)
    expect(byId(first, "u3 snapshot").body).toEqual({ userId: seed.users[2]!.userId, streamSequence: 4, exams: [], nextCursor: null });
    expect((byId(first, "u3 list").body as { totalCount: number }).totalCount).toBe(0);
    // never-had-exams user: watermark 0
    expect((byId(first, "u4 snapshot").body as { streamSequence: number }).streamSequence).toBe(0);
  });

  it("legacy behaviours the golden pins: microseconds only on SQL-formatted routes, the tie, the 3-row trend rule", () => {
    const tie = seed.users[0]!.import!.exams.filter((e) => e.createdAt === "2026-07-05T09:30:00.250125Z");
    expect(tie.length).toBe(2);
    const snapshot = byId(first, "u1 snapshot").body as { exams: Array<{ examId: string; createdAt: string }> };
    expect(snapshot.exams.filter((e) => e.createdAt === "2026-07-05T09:30:00.250125Z").map((e) => e.examId)).toEqual(tie.map((e) => e.id).sort());
    const byIdBody = byId(first, `u1 by-id ${tie[0]!.id}`).body as { createdAt: string };
    expect(byIdBody.createdAt).toBe("2026-07-05T09:30:00.250Z"); // JS Date: milliseconds only

    const trend = byId(first, "u1 trend-inputs").body as { subjects: Array<{ latestExamId: string; lastThreeNetsChronological: number[] }> };
    expect(trend.subjects.length).toBe(5);
    expect(new Set(trend.subjects.map((s) => s.latestExamId))).toEqual(new Set(["9e000000-0001-4000-8000-000000000005"]));
    // u2 has only two genel_deneme per subject: no trend row at all
    expect(byId(first, "u2 trend-inputs").body).toEqual({ subjects: [] });
  });

  it("the fixed clock helper pins only argument-less new Date() and always restores the real Date", async () => {
    const RealDate = Date;
    await withW9FixedClock(W9_ALTERNATE_CLOCK, async () => {
      expect(new Date().toISOString()).toBe(W9_ALTERNATE_CLOCK);
      expect(new Date(0).toISOString()).toBe("1970-01-01T00:00:00.000Z");
      expect(Math.abs(Date.now() - RealDate.prototype.getTime.call(new RealDate()))).toBeLessThan(60_000);
      expect(new RealDate() instanceof Date).toBe(true);
      expect(typeof Date()).toBe("string");
    });
    expect(Date).toBe(RealDate);
    await expect(withW9FixedClock(W9_ALTERNATE_CLOCK, async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(Date).toBe(RealDate);
  });
});

// ---------------------------------------------------------------------------------------------------------------------

describe("W9-L T7 record hashes (from the seed, never from route output)", () => {
  it("the committed hash file equals the oracle over the seed", async () => {
    expect(await readRepo(W9_HASHES_FIXTURE)).toBe(serializeW9Json(buildW9HistoricalRecordHashes(seed)));
  });

  it("lists exactly the live seed records (deleted exams excluded) in the T7 encodings", () => {
    const hashes = buildW9HistoricalRecordHashes(seed);
    const live = w9LiveSeedExams(seed);
    expect(hashes.recordCount).toBe(live.length);
    expect(hashes.records.map((r) => r.id).sort()).toEqual(live.map((l) => l.exam.id).sort());
    expect(hashes.records.some((r) => seed.deletions.some((d) => d.examId === r.id))).toBe(false);
    const sample = JSON.parse(hashes.records.find((r) => r.id === "9e000000-0002-4000-8000-000000000004")!.canonical) as Record<string, unknown>;
    expect(sample.createdAt).toBe("2026-06-15T20:15:30.123456Z");
    expect(sample.updatedAt).toBe("2026-06-15T20:15:31.000000Z");
    expect((sample.subjects as Array<{ net: string }>)[0]!.net).toBe("7.25");
    expect(Object.keys(sample).sort()).toEqual(
      ["createdAt", "date", "durationMin", "id", "name", "note", "publisher", "subjects", "topics", "totalQuestions", "type", "updatedAt", "userId"].sort(),
    );
  });

  it("is stable under row order and changes on every field (note null -> \"\", a microsecond, a net, publisher \"\" -> null)", () => {
    const u2 = seed.users[1]!;
    const imp = u2.import!;
    const examOf = (id: string) => imp.exams.find((e) => e.id === id)!;
    const hashOf = (examId: string, i: W9SeedImport = imp, exam = examOf(examId)) => w9HistoricalRecordHash(w9HistoricalRecord(u2.userId, exam, i));

    const reversed: W9SeedImport = { exams: [...imp.exams].reverse(), examSubjectResults: [...imp.examSubjectResults].reverse(), examTopicResults: [...imp.examTopicResults].reverse() };
    for (const e of imp.exams) expect(hashOf(e.id, reversed)).toBe(hashOf(e.id));

    const e1 = examOf("9e000000-0002-4000-8000-000000000001"); // note null, publisher null
    expect(hashOf(e1.id, imp, { ...e1, note: "" })).not.toBe(hashOf(e1.id));
    const e2 = examOf("9e000000-0002-4000-8000-000000000002"); // publisher ""
    expect(hashOf(e2.id, imp, { ...e2, publisher: null })).not.toBe(hashOf(e2.id));
    const e4 = examOf("9e000000-0002-4000-8000-000000000004");
    expect(hashOf(e4.id, imp, { ...e4, updatedAt: "2026-06-15T20:15:31.000001Z" })).not.toBe(hashOf(e4.id));
    // T7: no Unicode normalization. e4's name carries a decomposed O+U+0308; an NFC-normalizing implementation must miss.
    expect(e4.name.normalize("NFC")).not.toBe(e4.name);
    expect(hashOf(e4.id, imp, { ...e4, name: e4.name.normalize("NFC") })).not.toBe(hashOf(e4.id));
    const committed = buildW9HistoricalRecordHashes(seed).records.find((r) => r.id === e4.id)!;
    expect(committed.canonical.includes("O\u0308n")).toBe(true);
    // net 7.25 -> 7.50 (one wrong answer fewer)
    const lessWrong = withImport(seed, 1, (i) => ({
      ...i,
      examSubjectResults: i.examSubjectResults.map((s) => (s.examId === e4.id ? { ...s, wrong: s.wrong - 1, blank: s.blank + 1 } : s)),
    })).users[1]!.import!;
    expect(hashOf(e4.id, lessWrong)).not.toBe(hashOf(e4.id));
  });
});

// ---------------------------------------------------------------------------------------------------------------------

describe("W9-L net and grading fixtures (drift guard)", () => {
  it("the committed net fixtures equal both legacy formula copies, which agree on every case", async () => {
    const built = buildW9NetFixtures([
      { source: W9_EXAMS_NET_COPY, calculateNet: examsApiCalculateNet },
      { source: W9_CORE_NET_COPY, calculateNet: coreCalculateNet },
    ]);
    expect(await readRepo(W9_NET_FIXTURE)).toBe(serializeW9Json(built));
    expect(built.cases.map((c) => c.net)).toContain("999.75");
    expect(built.cases.map((c) => c.net)).toContain("-0.25");
    expect(() => buildW9NetFixtures([{ source: "a", calculateNet: examsApiCalculateNet }, { source: "planted", calculateNet: (c, w) => c - w / 3 }])).toThrow(/disagree/);
  });

  it("the committed grading fixtures equal the independent oracle over the pool rev-c46701e1", async () => {
    const poolText = await readRepo(W9_POOL_RESOURCE);
    const built = buildW9GradingFixtures(poolText);
    expect(await readRepo(W9_GRADING_FIXTURE)).toBe(serializeW9Json(built));
    expect(built.attempts.length).toBe(W9_ATTEMPT_SPECS.length);
    expect(built.attempts.length).toBeGreaterThanOrEqual(20);
    expect(Math.max(...built.attempts.map((a) => a.questionCount))).toBe(120);
    expect(built.gaps.map((g) => g.subject)).toEqual(["vatandaslik"]);
    const pool = parseW9Pool(poolText);
    const optionCount = new Map(pool.items.map((i) => [i.legacyId, i.distractors.length + 1]));
    for (const a of built.attempts) {
      const total = a.expected.sections.reduce((n, s) => n + s.correct + s.wrong + s.blank, 0);
      expect(total, a.key).toBe(a.questionCount);
      for (const item of a.items) {
        if (item.selectedPosition !== null) {
          expect(item.selectedPosition).toBeGreaterThanOrEqual(0);
          expect(item.selectedPosition).toBeLessThan(optionCount.get(item.legacyItemId)!);
        }
      }
    }
    // bite: a planted divisor-3 net never yields fixtures (its nets are not exact at scale 2), and a planted
    // divisor-2 net changes the expected nets
    expect(() => buildW9GradingFixtures(poolText, (c, w) => c - w / 3)).toThrow(/not exactly representable/);
    expect(serializeW9Json(buildW9GradingFixtures(poolText, (c, w) => c - w / 2))).not.toBe(serializeW9Json(built));
  });

  it("java.util.Random and the QB option shuffle match vectors computed once on JDK 21 (Temurin 21.0.12)", () => {
    const r = new W9JavaRandom(BigInt(42));
    expect([r.nextInt(), r.nextInt(10), r.nextInt(11), r.nextInt(8)]).toEqual([-1170105035, 3, 8, 0]);
    const n = new W9JavaRandom(BigInt("-1234567890123456789"));
    expect([n.nextInt(7), n.nextInt(1 << 30), n.nextInt(1000000007)]).toEqual([2, 674200266, 494561471]);

    // permutation = original index ([correct, ...distractors]) found at each stored position
    const vectors: Array<[string, number[]]> = [
      ["COG-01-turkiyenin-cografi-konumu#1", [4, 0, 5, 3, 1, 2]],
      ["COG-01-turkiyenin-cografi-konumu#2", [4, 3, 5, 2, 0, 1, 6]],
      ["COG-03-dis-kuvvetler-yer-sekilleri#7", [10, 0, 4, 7, 2, 3, 5, 1, 9, 8, 6]],
      ["TRK-12-cumle-turleri#1", [1, 9, 3, 4, 7, 8, 2, 5, 0, 10, 6]],
      ["MAT-03-bolme-bolunebilme#1", [5, 6, 1, 2, 4, 3, 7, 0]],
    ];
    for (const [legacyId, permutation] of vectors) {
      const tokens = permutation.map((_, k) => `#${k}`);
      const order = w9BaselineOptionOrder({ legacyId, correct: tokens[0]!, distractors: tokens.slice(1) });
      expect(order.map((t) => Number(t.slice(1))), legacyId).toEqual(permutation);
    }
  });
});
