/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N") — the topic → concept mapping worksheet: 104 rows, derived
 * `curriculum_topic_id`s equal to the Spring `CurriculumIdentity` pins, the 6 `guncel` rows flagged
 * `KE_SUBJECT_MISSING`, and nothing pre-filled (no disposition, no concept, no string matching).
 *
 * The pure half always runs. The KE inventory read runs on the W7 live PostgreSQL 17 lane only
 * (`W7_LIVE_PG_REQUIRED=1 W7_PROGRESS_LIVE_PG_URL=<PG17 admin URL>`; T17 — unset → that describe is skipped, which is
 * evidence of nothing), against a scratch database carrying the KE `concept` / `concept_redirect` tables created from
 * the Core migration `0009_knowledge_engine_schema.sql` itself.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CANONICAL_TOPICS, CURRICULUM_VERSION } from "@kpss/curriculum";
import {
  CURRICULUM_REGISTRY_IDENTITY_NAMESPACE,
  KE_SUBJECT_MISSING,
  buildTopicConceptWorksheet,
  curriculumTopicId,
  formatInventoryCsv,
  formatWorksheetCsv,
  summarizeWorksheet,
  type KeConceptInventoryRow,
} from "@/lib/migration/learning/topic-concept-worksheet";
import {
  createProgressScratchDatabase,
  W7_LIVE_PG_REQUIRED,
  type ProgressScratchDatabase,
} from "../../services/progress-api/src/__tests__/support/w7-live-pg-lane";
import { INVENTORY_FILE, WORKSHEET_FILE, runWorksheetCli } from "../../scripts/learning/export-topic-concept-worksheet";
import { readKeConceptInventory } from "../../scripts/learning/lib/ke-concept-inventory-sql";
import { withReadOnlySnapshot } from "../../scripts/learning/lib/topic-reference-census-sql";

const REPO = path.resolve(__dirname, "../..");
const KE_MIGRATION = path.join(REPO, "src/db/migrations/0009_knowledge_engine_schema.sql");

/**
 * Produced by the Spring class itself (`dev.kpssos.platform.curriculum.CurriculumIdentity.topicId("1.0", s, t)`, run on
 * the compiled `platform-curriculum` classes), not by the TS port under test.
 */
const CURRICULUM_IDENTITY_PINS: ReadonlyArray<readonly [string, string, string]> = [
  ["turkce", "sozcukte-anlam", "e83de1fd-ee28-3719-afbc-f179e393e333"],
  ["matematik", "rasyonel-sayilar", "4fc65edf-f870-3a14-a84e-39decd2026c2"],
  ["tarih", "islamiyet-oncesi-turk-tarihi", "8ba55771-7fbd-3af4-bc7a-d368be5f5bf7"],
  ["cografya", "turkiyede-hayvancilik", "0f24a607-60df-3a02-b77e-b319ab545659"],
  ["guncel", "onemli-gunler-mevzuat", "ebb81c5a-c033-3178-b180-343144af4b8a"],
];

/** The KE subject enum labels as the Core migration declares them (never hand-listed here). */
function keSubjectsFromMigration(): string[] {
  const sql = fs.readFileSync(KE_MIGRATION, "utf8");
  const m = /CREATE TYPE "public"\."ke_subject" AS ENUM\(([^)]*)\)/.exec(sql);
  if (!m) throw new Error("ke_subject enum not found in 0009");
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

/** A minimal RFC 4180 reader (quoted cells, doubled quotes, CRLF records). */
function parseCsv(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      record.push(cell);
      cell = "";
    } else if (ch === "\r" && text[i + 1] === "\n") {
      record.push(cell);
      records.push(record);
      record = [];
      cell = "";
      i++;
    } else cell += ch;
  }
  if (cell !== "" || record.length > 0) records.push([...record, cell]);
  return records;
}

describe("W7-N topic → concept worksheet (pure)", () => {
  const keSubjects = keSubjectsFromMigration();
  const rows = buildTopicConceptWorksheet(CANONICAL_TOPICS, CURRICULUM_VERSION, keSubjects);

  it("has exactly the 104 topics of CurriculumVersion v1, each once, in curriculum order", () => {
    expect(CURRICULUM_VERSION).toBe("1.0");
    expect(rows).toHaveLength(104);
    expect(new Set(rows.map((r) => `${r.subjectKey}::${r.topicKey}`)).size).toBe(104);
    expect(rows.map((r) => r.topicKey)).toEqual(CANONICAL_TOPICS.map((t) => t.key));
    expect(rows.map((r) => r.topicName)).toEqual(CANONICAL_TOPICS.map((t) => t.name));
    expect(new Set(rows.map((r) => r.curriculumTopicId)).size).toBe(104);
  });

  it("derives curriculum_topic_id equal to the CurriculumIdentity pins (5 sampled topics)", () => {
    expect(CURRICULUM_REGISTRY_IDENTITY_NAMESPACE).toBe("kpss-os:curriculum-registry:v1");
    for (const [subjectKey, topicKey, pinned] of CURRICULUM_IDENTITY_PINS) {
      const row = rows.find((r) => r.subjectKey === subjectKey && r.topicKey === topicKey);
      expect(row, `${subjectKey}/${topicKey}`).toBeDefined();
      expect(row!.curriculumTopicId).toBe(pinned);
      expect(curriculumTopicId("1.0", subjectKey, topicKey)).toBe(pinned);
    }
    expect(() => curriculumTopicId("1.0", "turkce", " ")).toThrow();
  });

  it("flags exactly the 6 guncel rows KE_SUBJECT_MISSING (the KE subject enum has no guncel)", () => {
    expect(keSubjects).not.toContain("guncel");
    expect(keSubjects).toHaveLength(5);
    const flagged = rows.filter((r) => r.flag === KE_SUBJECT_MISSING);
    expect(flagged).toHaveLength(6);
    expect(flagged.every((r) => r.subjectKey === "guncel")).toBe(true);
    expect(rows.filter((r) => r.subjectKey === "guncel")).toHaveLength(6);
    expect(rows.filter((r) => r.flag !== "" && r.flag !== KE_SUBJECT_MISSING)).toEqual([]);
  });

  it("pre-fills nothing and matches no strings, even when a concept carries a topic's exact name", () => {
    const sameName: KeConceptInventoryRow[] = rows.slice(0, 10).map((r) => ({
      conceptId: randomUUID(),
      keSubject: r.subjectKey === "guncel" ? "turkce" : r.subjectKey,
      canonicalName: r.topicName,
      lifecycleStatus: "published",
      redirectToConceptId: null,
    }));
    expect(rows.every((r) => r.disposition === "" && r.conceptIds === "")).toBe(true);
    const csv = parseCsv(formatWorksheetCsv(rows));
    expect(csv[0]).toEqual(["subject_key", "topic_key", "topic_name", "curriculum_topic_id", "flag", "disposition", "concept_ids"]);
    expect(csv).toHaveLength(105);
    expect(csv.slice(1).every((r) => r[5] === "" && r[6] === "")).toBe(true);
    const summary = summarizeWorksheet(rows, sameName, keSubjects);
    expect(summary).toMatchObject({ topics: 104, flaggedKeSubjectMissing: 6, prefilled: 0, keConcepts: 10 });
    // no concept id reaches the worksheet file
    const worksheetText = formatWorksheetCsv(rows);
    for (const c of sameName) expect(worksheetText).not.toContain(c.conceptId);
  });

  it("quotes CSV cells that need it (RFC 4180) and refuses a duplicate topic", () => {
    const inv = formatInventoryCsv([{ conceptId: "c", keSubject: "tarih", canonicalName: 'Ad, "soyad"', lifecycleStatus: "draft", redirectToConceptId: null }]);
    expect(inv).toBe('concept_id,ke_subject,canonical_name,lifecycle_status,redirect_to_concept_id\r\nc,tarih,"Ad, ""soyad""",draft,\r\n');
    expect(() => buildTopicConceptWorksheet([CANONICAL_TOPICS[0], CANONICAL_TOPICS[0]], "1.0", keSubjects)).toThrow(/duplicate/);
  });
});

describe.skipIf(!W7_LIVE_PG_REQUIRED)("W7-N topic → concept worksheet — PostgreSQL 17 lane: KE inventory read-only", () => {
  let db: ProgressScratchDatabase;
  const outRoot = fs.mkdtempSync(path.join(os.tmpdir(), "w7n-worksheet-"));
  const conceptA = randomUUID();
  const conceptB = randomUUID();
  const conceptC = randomUUID();

  beforeAll(async () => {
    db = await createProgressScratchDatabase("w7n_core");
    // the KE enums and the two inventory tables, exactly as the Core migration declares them
    const statements = fs.readFileSync(KE_MIGRATION, "utf8").split("--> statement-breakpoint").map((s) => s.trim());
    const wanted = statements.filter((s) =>
      /^CREATE TYPE "public"\."(ke_subject|ke_status)"/.test(s) || /^CREATE TABLE "(concept|concept_redirect)" \(/.test(s),
    );
    expect(wanted).toHaveLength(4);
    for (const s of wanted) await db.sql.unsafe(s);
    const owner = randomUUID();
    // conceptA carries a topic's exact display name: the worksheet must still not propose it
    await db.sql`
      INSERT INTO concept (id, unit_owner_id, domain_owner_id, canonical_name, short_definition, subject, lifecycle_status) VALUES
        (${conceptA}, ${owner}, ${owner}, ${CANONICAL_TOPICS[0].name}, 'd', 'turkce', 'published'),
        (${conceptB}, ${owner}, ${owner}, 'Kavram B', 'd', 'tarih', 'draft'),
        (${conceptC}, ${owner}, ${owner}, 'Kavram C', 'd', 'tarih', 'published')
    `;
    await db.sql`INSERT INTO concept_redirect (from_concept_id, to_concept_id) VALUES (${conceptB}, ${conceptC})`;
  }, 120_000);

  afterAll(async () => {
    await db?.drop();
    fs.rmSync(outRoot, { recursive: true, force: true });
  });

  it("reads the KE subject enum and every concept with its redirect, in one read-only snapshot", async () => {
    const inv = await readKeConceptInventory(db.sql);
    expect(inv.keSubjects).toEqual(keSubjectsFromMigration());
    expect(inv.concepts).toHaveLength(3);
    expect(inv.concepts.find((c) => c.conceptId === conceptB)).toMatchObject({ keSubject: "tarih", lifecycleStatus: "draft", redirectToConceptId: conceptC });
    expect(inv.concepts.find((c) => c.conceptId === conceptA)?.redirectToConceptId).toBeNull();
    await expect(
      withReadOnlySnapshot(db.sql, async (tx) => tx`INSERT INTO concept_redirect (from_concept_id, to_concept_id) VALUES (${randomUUID()}, ${conceptC})`),
    ).rejects.toMatchObject({ code: "25006" });
  });

  it("the CLI writes the 104-row worksheet (6 flagged, nothing pre-filled) and the inventory as read", async () => {
    const out = path.join(outRoot, "run");
    const run = await runWorksheetCli(["--core-db-url", db.url, "--out", out]);
    expect(run.exitCode, run.output).toBe(0);
    const summary = JSON.parse(run.output);
    expect(summary).toMatchObject({ topics: 104, flaggedKeSubjectMissing: 6, prefilled: 0, keConcepts: 3, keConceptsRedirected: 1 });
    const worksheet = parseCsv(fs.readFileSync(path.join(out, WORKSHEET_FILE), "utf8"));
    expect(worksheet).toHaveLength(105);
    expect(worksheet.slice(1).filter((r) => r[4] === KE_SUBJECT_MISSING).map((r) => r[0])).toEqual(Array(6).fill("guncel"));
    expect(worksheet.slice(1).every((r) => r[5] === "" && r[6] === "")).toBe(true);
    const worksheetText = fs.readFileSync(path.join(out, WORKSHEET_FILE), "utf8");
    for (const id of [conceptA, conceptB, conceptC]) expect(worksheetText).not.toContain(id);
    const inventory = parseCsv(fs.readFileSync(path.join(out, INVENTORY_FILE), "utf8"));
    expect(inventory).toHaveLength(4);
    expect(inventory.map((r) => r[0]).slice(1).sort()).toEqual([conceptA, conceptB, conceptC].sort());
  });

  it("refuses a non-empty --out and a non-local URL without --allow-non-local-read-only", async () => {
    const busy = path.join(outRoot, "busy");
    fs.mkdirSync(busy);
    fs.writeFileSync(path.join(busy, "x"), "x");
    expect((await runWorksheetCli(["--core-db-url", db.url, "--out", busy])).exitCode).toBe(2);
    const remote = await runWorksheetCli(["--core-db-url", "postgres://u:p@db.example.com:5432/core", "--out", path.join(outRoot, "remote")]);
    expect(remote.exitCode).toBe(2);
    expect(remote.output).not.toContain("db.example.com");
  });
});
