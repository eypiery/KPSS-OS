/**
 * @fileoverview W8-P — `planner-fact-write-path-scan` (WAVE8_EXECUTION_BRIEF §4 W8-P, §2 T4): every INSERT / UPDATE /
 * DELETE / TRUNCATE on the two Planner business tables (`program_days`, `tasks`) under
 * `services/planner-api/src/adapters` sits in one of exactly EIGHT writer methods of the Postgres repository, and each of
 * them emits the W8 Planner facts in the same body, AFTER its `planner.day.changed` emission and after every write.
 *
 * Non-vacuous by construction:
 *  - the writer method set is pinned exactly (the W4-A / W7-P `REQUIRED_WRITERS` form), so a new writer — or a writer
 *    moving to another method — fails here until it is reviewed;
 *  - the match count is at least the count at dba206a (14 write statements; multi-line templates are matched because
 *    `\s+` spans the line breaks);
 *  - every write statement collects its written rows with `RETURNING id` (T4: one fact per row a statement really
 *    wrote), and `emitPlannerFacts(` follows the last `emitPlannerDayChanges(` and the last write of the body (T4 lock
 *    order `planner_stream` → `planner_fact_stream`);
 *  - a bite fixture: a synthetic non-emitting writer, a writer that emits facts BEFORE `planner.day.changed`, and a
 *    write without `RETURNING` are all reported.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ADAPTERS = fileURLToPath(new URL("../adapters/", import.meta.url));
const REPOSITORY = "postgres-planner-repository.ts";

const WRITE_RE = /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+(?:ONLY\s+)?(?:public\.)?(program_days|tasks)\b/gi;

/** The match count of {@link WRITE_RE} over the repository at dba206a (the Wave 8 R1 base). */
const MATCH_COUNT_AT_DBA206A = 14;

/** The eight legacy writers (WAVE8_EXECUTION_BRIEF §0 "Writers"). */
const REQUIRED_WRITERS = [
  "appendTask",
  "carryOverPendingTasks",
  "declareRestDay",
  "ensureProvisioned",
  "importProgram",
  "reconcileTasks",
  "sealDay",
  "setTaskStatus",
] as const;

const FACTS_CALL = "emitPlannerFacts(";
const DAY_CHANGES_CALL = "emitPlannerDayChanges(";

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
  writers: string[];
  /** Writer methods whose body never calls `emitPlannerFacts(`. */
  nonEmitting: string[];
  /** Writer methods whose `emitPlannerFacts(` is not after the last `emitPlannerDayChanges(` and the last write. */
  wrongOrder: string[];
  /** Write statements (`<method>:<table>`) whose template has no `RETURNING id`. */
  withoutReturning: string[];
}

/** The tagged-template text of the statement starting at `idx` (up to the closing backtick). */
function statementAt(source: string, idx: number): string {
  const close = source.indexOf("`", idx);
  return close < 0 ? source.slice(idx) : source.slice(idx, close);
}

function analyze(source: string): Analysis {
  const ms = methods(source);
  const writerSet = new Set<string>();
  const withoutReturning: string[] = [];
  let matchCount = 0;
  for (const m of source.matchAll(WRITE_RE)) {
    matchCount++;
    const idx = m.index ?? 0;
    const owner = ms.find((x) => x.start <= idx && idx < x.end)?.name ?? "<module>";
    writerSet.add(owner);
    if (!/\bRETURNING\s+id\b/i.test(statementAt(source, idx))) withoutReturning.push(`${owner}:${m[1].toLowerCase()}`);
  }
  const writers = [...writerSet].sort();
  const nonEmitting: string[] = [];
  const wrongOrder: string[] = [];
  for (const name of writers) {
    const m = ms.find((x) => x.name === name);
    const body = m ? source.slice(m.start, m.end) : "";
    const factsAt = body.lastIndexOf(FACTS_CALL);
    if (factsAt < 0) {
      nonEmitting.push(name);
      continue;
    }
    let lastWrite = -1;
    for (const w of body.matchAll(new RegExp(WRITE_RE.source, "gi"))) lastWrite = Math.max(lastWrite, w.index ?? -1);
    const dayChangesAt = body.lastIndexOf(DAY_CHANGES_CALL);
    if (dayChangesAt < 0 || factsAt < dayChangesAt || factsAt < lastWrite || body.indexOf(FACTS_CALL) < dayChangesAt) {
      wrongOrder.push(name);
    }
  }
  return { matchCount, writers, nonEmitting, wrongOrder, withoutReturning: withoutReturning.sort() };
}

function adapterFiles(): string[] {
  return readdirSync(ADAPTERS)
    .filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts") && statSync(path.join(ADAPTERS, n)).isFile())
    .sort();
}

describe("W8-P — planner-fact-write-path-scan", () => {
  it("the two business tables are written ONLY by exactly the eight pinned writers of the Postgres repository", () => {
    for (const file of adapterFiles()) {
      if (file === REPOSITORY) continue;
      expect(readFileSync(path.join(ADAPTERS, file), "utf8").match(WRITE_RE) ?? [], `${file} writes a planner table`).toEqual([]);
    }
    const a = analyze(readFileSync(path.join(ADAPTERS, REPOSITORY), "utf8"));
    expect(a.matchCount, "the scan sees at least the dba206a writes (not vacuous)").toBeGreaterThanOrEqual(MATCH_COUNT_AT_DBA206A);
    expect(a.writers).toEqual([...REQUIRED_WRITERS]);
    expect(a.writers).toHaveLength(8);
  });

  it("every writer emits the Planner facts after planner.day.changed and after its last write; every write collects RETURNING id", () => {
    const a = analyze(readFileSync(path.join(ADAPTERS, REPOSITORY), "utf8"));
    expect(a.nonEmitting).toEqual([]);
    expect(a.wrongOrder).toEqual([]);
    expect(a.withoutReturning).toEqual([]);
  });

  it("the in-memory twin has no fact emission and no outbox (interface parity only)", () => {
    const inMemory = readFileSync(path.join(ADAPTERS, "in-memory-planner-repository.ts"), "utf8");
    expect(inMemory).not.toContain(FACTS_CALL);
    expect(inMemory).not.toContain("domain_outbox");
  });

  it("the guard BITES: a non-emitting writer, facts before planner.day.changed and a write without RETURNING are reported", () => {
    const synthetic = [
      "export class X {",
      "  async sneaky(u: string) {",
      "    await tx`",
      "      UPDATE tasks",
      "      SET status = 'x' WHERE user_id = ${u}::uuid",
      "      RETURNING id",
      "    `;",
      "    await emitPlannerDayChanges(tx, { userId: u, programDayIds: [], context });",
      "  }",
      "",
      "  async earlyFacts(u: string) {",
      "    const r = await tx`",
      "      INSERT INTO",
      "        program_days (user_id) VALUES (${u}::uuid) RETURNING id",
      "    `;",
      "    await emitPlannerFacts(tx, { userId: u, cause: 'imported', programDayIds: [r[0].id], context });",
      "    await emitPlannerDayChanges(tx, { userId: u, programDayIds: [r[0].id], context });",
      "  }",
      "",
      "  async noReturning(u: string) {",
      "    await tx`DELETE FROM tasks WHERE user_id = ${u}::uuid`;",
      "    await emitPlannerDayChanges(tx, { userId: u, programDayIds: [], context });",
      "    await emitPlannerFacts(tx, { userId: u, cause: 'sealed', context });",
      "  }",
      "}",
    ].join("\n");
    const a = analyze(synthetic);
    expect(a.matchCount).toBe(3);
    expect(a.writers).toEqual(["earlyFacts", "noReturning", "sneaky"]);
    expect(a.nonEmitting).toEqual(["sneaky"]);
    expect(a.wrongOrder).toEqual(["earlyFacts"]);
    expect(a.withoutReturning).toEqual(["noReturning:tasks"]);
  });
});
