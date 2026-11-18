/**
 * @fileoverview W7-P — `learning-write-path-scan` (WAVE7_EXECUTION_BRIEF §4 W7-P, T4, Risk 19): every INSERT / UPDATE /
 * DELETE / TRUNCATE on the five learner tables (`user_topic_progress`, `wrong_answers`, `sr_items`, `sr_reviews`,
 * `study_sessions`) under `services/progress-api/src/adapters` sits in a function that emits Learning facts.
 *
 * Non-vacuous by construction:
 *  - the writer method set of EACH table is pinned exactly (the W4-A `REQUIRED_WRITERS` form), so a new writer — or a
 *    writer moving to another method — fails here until it is reviewed;
 *  - the match count is at least the count at 970f06c (27; the multi-line `this.sql` / `tx` templates are matched, since
 *    `\s+` spans the line breaks of `INSERT INTO user_topic_progress (\n …`);
 *  - every writer takes the learner's learning-fact stream lock (upsert-then-lock) BEFORE its first write and emits in
 *    the same body (`createSrItemInTransaction` is called only by writers that took the lock);
 *  - a bite case: a synthetic method with a non-emitting `UPDATE sr_items` / `INSERT INTO user_topic_progress` is
 *    reported.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ADAPTERS = fileURLToPath(new URL("../adapters/", import.meta.url));
const REPOSITORY = "postgres-progress-repository.ts";

const WRITE_RE =
  /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+(?:ONLY\s+)?(?:public\.)?(user_topic_progress|wrong_answers|sr_items|sr_reviews|study_sessions)\b/gi;

/** The match count of {@link WRITE_RE} over the repository at 970f06c (the Wave 7 brief base). */
const MATCH_COUNT_AT_970F06C = 27;

/** The pinned writer methods per table (W7-P records these sets in WAVE7 §7). */
const REQUIRED_WRITERS: Record<string, readonly string[]> = {
  user_topic_progress: ["importBackup", "runCronMastery", "setTopicCompleted", "updateMastery"],
  wrong_answers: ["createWrongAnswer", "deleteWrongAnswer", "importBackup", "recordReview", "setPhotoPath", "updateWrongAnswer"],
  sr_items: ["createSrItemInTransaction", "deleteWrongAnswer", "importBackup", "recordReview"],
  sr_reviews: ["deleteWrongAnswer", "importBackup", "recordReview"],
  study_sessions: ["createStudySession", "deleteStudySession", "importBackup", "updateStudySession"],
};

const EMIT_RE = /emitLearningFacts\(|emitLearningRemovalsByOwner\(/;
const LOCK_RE = /lockLearningFactStreams?\(/;
/** The private insert helper emits; its callers hold the lock. */
const LOCKED_BY_CALLER = new Set(["createSrItemInTransaction"]);

interface Method {
  name: string;
  start: number;
  end: number;
}

function methods(source: string): Method[] {
  const re = /^ {2}(?:public |private )?(?:async )?([A-Za-z0-9_]+)\s*(?:<[^>]*>)?\(/gm;
  const found: Array<{ name: string; start: number }> = [];
  for (let m = re.exec(source); m; m = re.exec(source)) found.push({ name: m[1], start: m.index });
  return found.map((f, i) => ({ ...f, end: i + 1 < found.length ? found[i + 1].start : source.length }));
}

interface Analysis {
  matchCount: number;
  writers: Map<string, Set<string>>;
  /** Writer methods whose body does not emit. */
  nonEmitting: string[];
  /** Writer methods (lock not delegated) that write before taking the learning-fact stream lock, or never take it. */
  lockAfterWrite: string[];
}

function analyze(source: string): Analysis {
  const ms = methods(source);
  const writers = new Map<string, Set<string>>();
  const writerMethods = new Set<string>();
  let matchCount = 0;
  for (const m of source.matchAll(WRITE_RE)) {
    matchCount++;
    const idx = m.index ?? 0;
    const owner = ms.find((x) => x.start <= idx && idx < x.end)?.name ?? "<module>";
    const table = m[1].toLowerCase();
    if (!writers.has(table)) writers.set(table, new Set());
    writers.get(table)!.add(owner);
    writerMethods.add(owner);
  }
  const nonEmitting: string[] = [];
  const lockAfterWrite: string[] = [];
  for (const name of [...writerMethods].sort()) {
    const m = ms.find((x) => x.name === name);
    if (!m) {
      nonEmitting.push(name);
      continue;
    }
    const body = source.slice(m.start, m.end);
    if (!EMIT_RE.test(body)) nonEmitting.push(name);
    if (LOCKED_BY_CALLER.has(name)) continue;
    const lockAt = body.search(LOCK_RE);
    const firstWrite = body.search(new RegExp(WRITE_RE.source, "i"));
    if (lockAt < 0 || lockAt > firstWrite) lockAfterWrite.push(name);
  }
  return { matchCount, writers, nonEmitting, lockAfterWrite };
}

function adapterFiles(): string[] {
  return readdirSync(ADAPTERS)
    .filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts") && statSync(path.join(ADAPTERS, n)).isFile())
    .sort();
}

describe("W7-P — learning-write-path-scan", () => {
  it("the five tables are written ONLY by the pinned methods of the Postgres repository", () => {
    for (const file of adapterFiles()) {
      if (file === REPOSITORY) continue;
      expect(readFileSync(path.join(ADAPTERS, file), "utf8").match(WRITE_RE) ?? [], `${file} writes a learner table`).toEqual([]);
    }
    const a = analyze(readFileSync(path.join(ADAPTERS, REPOSITORY), "utf8"));
    expect(a.matchCount, "the scan sees at least the 970f06c writes (not vacuous)").toBeGreaterThanOrEqual(MATCH_COUNT_AT_970F06C);
    expect([...a.writers.keys()].sort()).toEqual(Object.keys(REQUIRED_WRITERS).sort());
    for (const [table, expected] of Object.entries(REQUIRED_WRITERS)) {
      expect([...(a.writers.get(table) ?? [])].sort(), table).toEqual([...expected].sort());
    }
  });

  it("every writer emits Learning facts in the same body and takes the learning-fact stream lock before its first write", () => {
    const source = readFileSync(path.join(ADAPTERS, REPOSITORY), "utf8");
    const a = analyze(source);
    expect(a.nonEmitting).toEqual([]);
    expect(a.lockAfterWrite).toEqual([]);
    // the helper whose lock is delegated is called only by writers that lock first
    const ms = methods(source);
    for (const caller of ms.filter((m) => !LOCKED_BY_CALLER.has(m.name) && source.slice(m.start, m.end).includes("createSrItemInTransaction("))) {
      const body = source.slice(caller.start, caller.end);
      const lockAt = body.search(LOCK_RE);
      expect(lockAt, `${caller.name}: locks the learning-fact stream`).toBeGreaterThanOrEqual(0);
      expect(lockAt, `${caller.name}: before calling the insert helper`).toBeLessThan(body.indexOf("createSrItemInTransaction("));
    }
    // the cron's per-topic step locks the stream before reading its inputs (T20)
    const cron = ms.find((m) => m.name === "runCronMastery")!;
    const cronBody = source.slice(cron.start, cron.end);
    expect(cronBody.search(LOCK_RE)).toBeLessThan(cronBody.indexOf("ORDER BY date DESC, created_at DESC"));
    expect(cronBody).toContain("this.sql.begin(");
  });

  it("the guard BITES: a non-emitting multi-line UPDATE sr_items / INSERT INTO user_topic_progress, and a write before the lock, are detected", () => {
    const synthetic = [
      "export class X {",
      "  async sneaky(u: string) {",
      "    await this.sql`",
      "      UPDATE sr_items",
      "      SET status = 'x' WHERE user_id = ${u}::uuid",
      "    `;",
      "  }",
      "",
      "  async alsoSneaky(u: string) {",
      "    await this.sql`",
      "      INSERT INTO",
      "        user_topic_progress (user_id, topic_id) VALUES (${u}::uuid, 't')",
      "    `;",
      "  }",
      "",
      "  async lateLock(u: string) {",
      "    await tx`DELETE FROM sr_reviews WHERE user_id = ${u}::uuid`;",
      "    await lockLearningFactStream(tx, u);",
      "    await emitLearningFacts(tx, u, [], ctx, at);",
      "  }",
      "}",
    ].join("\n");
    const a = analyze(synthetic);
    expect(a.matchCount).toBe(3);
    expect([...a.writers.get("sr_items")!]).toEqual(["sneaky"]);
    expect([...a.writers.get("user_topic_progress")!]).toEqual(["alsoSneaky"]);
    expect(a.nonEmitting).toEqual(["alsoSneaky", "sneaky"]);
    expect(a.lockAfterWrite).toEqual(["alsoSneaky", "lateLock", "sneaky"]);
  });
});
