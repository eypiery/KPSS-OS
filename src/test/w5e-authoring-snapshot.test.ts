/**
 * W5-E — the KE authoring snapshot pager, page API and export layout (src/lib/knowledge-engine/authoring-snapshot.ts,
 * scripts/ke/export-authoring-snapshot.ts), without a database: the pager runs over an in-memory row source, the page
 * API's typed failures are checked against the W5-C golden, and the file layout against brief §7 W3-6. The SQL row
 * encoding, REPEATABLE READ consistency and byte reproducibility against real PostgreSQL 17 are proven in
 * src/lib/knowledge-engine/__tests__/authoring-snapshot.integration.test.ts.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  KE_AUTHORING_TABLES,
  isKeGetAuthoringSnapshotResponse,
  keCanonicalJson,
  type KeAuthoringTable,
  type KeGetAuthoringSnapshotRequest,
  type KeGetAuthoringSnapshotResponse,
} from "@kpss/contracts";
import {
  KeAuthoringSnapshotError,
  KeAuthoringSnapshotRequestError,
  NonLocalKeDatabaseError,
  addRowToKeNumberCensus,
  assertLocalPostgresUrl,
  emptyKeNumberCensus,
  formatKeSnapshotCursor,
  isExactDoubleLiteral,
  keAuthoringSnapshotPages,
  parseKeSnapshotCursor,
  readKeAuthoringSnapshotPage,
  scanJsonNumberTokens,
  type KeSnapshotRowSource,
  type KeSqlRunner,
} from "@/lib/knowledge-engine/authoring-snapshot";
import {
  exportKeAuthoringSnapshotToDirectory,
  keSnapshotPageFileName,
  serializeKeSnapshotPage,
} from "../../scripts/ke/export-authoring-snapshot";

const GOLDEN = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../../contracts/conformance/knowledge-engine.get-authoring-snapshot.v1.golden.json"), "utf-8"),
) as {
  tables: { table: string }[];
  requests: { request: KeGetAuthoringSnapshotRequest }[];
  rejectedRequests: { name: string; request: KeGetAuthoringSnapshotRequest }[];
  failureForRequest: { name: string; request: KeGetAuthoringSnapshotRequest; failure: string | null }[];
};

/** An in-memory row source: `counts[table]` synthetic rows per table (key column values ascending). */
function memorySource(counts: Partial<Record<KeAuthoringTable, number>>): KeSnapshotRowSource & { reads: number } {
  const source = {
    reads: 0,
    async readRows(table: KeAuthoringTable, limit: number, offset: number): Promise<string[]> {
      source.reads++;
      const n = counts[table] ?? 0;
      const rows: string[] = [];
      for (let i = offset; i < Math.min(n, offset + limit); i++) {
        const row: Record<string, unknown> = { id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, n: i };
        rowKeyColumns(table).forEach((c) => (row[c] = c === "position" || c === "version" ? i : `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`));
        rows.push(JSON.stringify(row));
      }
      return rows;
    },
  };
  return source;
}

function rowKeyColumns(table: KeAuthoringTable): string[] {
  const golden = GOLDEN.tables.find((t) => t.table === table) as { keyColumns: string[] } | undefined;
  return golden!.keyColumns;
}

async function allPages(source: KeSnapshotRowSource, watermark: number, limit: number): Promise<KeGetAuthoringSnapshotResponse[]> {
  const pages: KeGetAuthoringSnapshotResponse[] = [];
  for await (const read of keAuthoringSnapshotPages(source, watermark, limit)) pages.push(read.page);
  return pages;
}

describe("W5-E snapshot pager (layout invariants of the query contract)", () => {
  it("walks the 32 tables in the golden FK order and emits every table at least once", async () => {
    expect(KE_AUTHORING_TABLES).toEqual(GOLDEN.tables.map((t) => t.table));
    const pages = await allPages(memorySource({ concept: 3, concept_alias: 5, profile_role_assignment: 1 }), 7, 2);
    expect([...new Set(pages.map((p) => p.table))]).toEqual(KE_AUTHORING_TABLES);
    for (const page of pages) {
      expect(isKeGetAuthoringSnapshotResponse(page), page.table).toBe(true);
      expect(page.watermark).toBe(7);
      expect(page.rows.length).toBeLessThanOrEqual(2);
    }
    expect(pages.filter((p) => p.nextCursor === null)).toHaveLength(1);
    expect(pages.at(-1)).toMatchObject({ table: "profile_role_assignment", nextCursor: null });
    const concept = pages.filter((p) => p.table === "concept");
    expect(concept.map((p) => [p.tableRowOffset, p.rows.length])).toEqual([[0, 2], [2, 1]]);
    expect(pages.filter((p) => p.table === "concept_alias").map((p) => p.tableRowOffset)).toEqual([0, 2, 4]);
    expect(pages.filter((p) => p.table === "derived_source")).toEqual([
      { watermark: 7, table: "derived_source", tableRowOffset: 0, rows: [], nextCursor: formatKeSnapshotCursor(7, { table: "glossary_entry", offset: 0 }) },
    ]);
  });

  it("a page's nextCursor names exactly where the following page starts; an exactly-full table leaves no empty tail page", async () => {
    const pages = await allPages(memorySource({ concept: 4 }), 0, 2);
    for (let i = 0; i + 1 < pages.length; i++) {
      expect(parseKeSnapshotCursor(pages[i].nextCursor!)?.position).toEqual({ table: pages[i + 1].table, offset: pages[i + 1].tableRowOffset });
    }
    expect(pages.filter((p) => p.table === "concept").map((p) => p.rows.length)).toEqual([2, 2]);
    expect(pages).toHaveLength(KE_AUTHORING_TABLES.length + 1);
  });

  it("cursors round-trip and anything else is not a cursor", () => {
    const cursor = formatKeSnapshotCursor(4, { table: "concept", offset: 2 });
    expect(cursor).toBe("c:4:concept:2"); // the golden's example spelling
    expect(parseKeSnapshotCursor(cursor)).toEqual({ watermark: 4, position: { table: "concept", offset: 2 } });
    for (const bad of ["", "c:4:profiles:0", "c:04:concept:0", "c:4:concept:-1", "file:4:abc:0:0", "c:4:concept:2:9", "c:99999999999999999:concept:0"]) {
      expect(parseKeSnapshotCursor(bad), bad).toBeNull();
    }
  });
});

/** A runner that answers only the snapshot transaction's watermark read (and fails on anything else). */
function watermarkRunner(watermark: number): KeSqlRunner & { queries: string[] } {
  const queries: string[] = [];
  const self: KeSqlRunner & { queries: string[] } = {
    queries,
    async query<T extends Record<string, unknown>>(text: string): Promise<T[]> {
      queries.push(text);
      if (text.startsWith("set transaction")) return [];
      if (text.includes("from public.ke_authoring_stream")) return [{ last_sequence: String(watermark) } as unknown as T];
      throw new Error(`unexpected query in a unit test: ${text.slice(0, 60)}`);
    },
    async transaction<R>(fn: (tx: KeSqlRunner) => Promise<R>): Promise<R> {
      return fn(self);
    },
  };
  return self;
}

describe("W5-E snapshot page API (typed failures)", () => {
  it("golden failureForRequest: a cursor without a watermark is INVALID_CURSOR before any read", async () => {
    const failing = GOLDEN.failureForRequest.find((f) => f.failure === "INVALID_CURSOR")!;
    const runner = watermarkRunner(4);
    await expect(readKeAuthoringSnapshotPage(runner, failing.request)).rejects.toMatchObject({ code: "INVALID_CURSOR" });
    expect(runner.queries).toEqual([]);
  });

  it.each(GOLDEN.rejectedRequests.map((r) => [r.name, r.request] as const))("golden rejected request %s is a validation failure", async (_name, request) => {
    await expect(readKeAuthoringSnapshotPage(watermarkRunner(4), request)).rejects.toBeInstanceOf(KeAuthoringSnapshotRequestError);
  });

  it("a cursor for another watermark or of another source is INVALID_CURSOR; a moved database is SNAPSHOT_STALE", async () => {
    await expect(readKeAuthoringSnapshotPage(watermarkRunner(4), { watermark: 4, cursor: "c:3:concept:2" })).rejects.toMatchObject({ code: "INVALID_CURSOR" });
    await expect(readKeAuthoringSnapshotPage(watermarkRunner(4), { watermark: 4, cursor: "file:4:ab:0:0" })).rejects.toMatchObject({ code: "INVALID_CURSOR" });
    const stale = await readKeAuthoringSnapshotPage(watermarkRunner(5), { watermark: 4, cursor: "c:4:concept:2" }).catch((e: unknown) => e);
    expect(stale).toBeInstanceOf(KeAuthoringSnapshotError);
    expect((stale as KeAuthoringSnapshotError).code).toBe("SNAPSHOT_STALE");
  });
});

describe("W5-E body number census (brief §2 T4)", () => {
  it("finds number tokens outside strings only", () => {
    expect(scanJsonNumberTokens('{"a":1,"b":"2 3e5","c":[-0.5,1e+300],"d\\"9":true,"e":null,"f":12345678901234567890}')).toEqual([
      "1",
      "-0.5",
      "1e+300",
      "12345678901234567890",
    ]);
  });

  it("flags exactly the decimals a double cannot carry", () => {
    for (const exact of ["0", "-0", "1.0", "0.1", "1e300", "1000000000000000000000000000000", "5e-324", "0.30000000000000004", "9007199254740992"]) {
      expect(isExactDoubleLiteral(exact), exact).toBe(true);
    }
    for (const lossy of ["12345678901234567890", "9007199254740993", "0.1000000000000000055511151231257827", "1e400", "-1e400"]) {
      expect(isExactDoubleLiteral(lossy), lossy).toBe(false);
    }
  });

  it("counts safe integers, non-integers, unsafe integers and lossy numbers", () => {
    const census = emptyKeNumberCensus();
    addRowToKeNumberCensus(census, '{"a":1,"b":2.5,"c":9007199254740993,"d":"7","e":{"f":[3,4.25]}}');
    expect(census).toEqual({ numbers: 5, safeIntegers: 2, nonIntegers: 2, unsafeIntegers: 1, lossy: 1 });
  });
});

describe("W5-E local-only guard (the export-curriculum-snapshot precedent)", () => {
  it.each(["postgres://u:p@localhost:5432/db", "postgresql://u@127.0.0.1:54371/core", "postgres://[::1]:5432/db", "postgres://u@db.localhost/x", "postgres:///db?host=/var/run/postgresql"])(
    "accepts %s",
    (url) => expect(() => assertLocalPostgresUrl(url, "test")).not.toThrow(),
  );
  it.each([undefined, "", "not a url", "mysql://localhost/db", "postgres://u:p@db.supabase.co:5432/postgres", "postgres://u@127.0.0.1,10.0.0.1/db", "postgres://u@localhost/db?host=evil.example.com", "postgres:///db"])(
    "refuses %s without echoing it",
    (url) => {
      const error = (() => {
        try {
          assertLocalPostgresUrl(url, "test");
        } catch (e) {
          return e;
        }
      })();
      expect(error).toBeInstanceOf(NonLocalKeDatabaseError);
      if (url) expect((error as Error).message).not.toContain(url);
    },
  );
});

describe("W5-E export layout (brief §7 W3-6)", () => {
  it("names pages page-000001.json … so ascending file-name order is page order", () => {
    expect(keSnapshotPageFileName(0)).toBe("page-000001.json");
    expect(keSnapshotPageFileName(41)).toBe("page-000042.json");
    const names = [9, 10, 99, 100, 0].map(keSnapshotPageFileName);
    expect([...names].sort()).toEqual([0, 9, 10, 99, 100].map(keSnapshotPageFileName));
    expect(() => keSnapshotPageFileName(-1)).toThrow();
    expect(() => keSnapshotPageFileName(999_999)).toThrow();
  });

  it("serializes a page as its RFC 8785 canonical JSON (no trailing newline)", () => {
    const page: KeGetAuthoringSnapshotResponse = { watermark: 4, table: "concept", tableRowOffset: 0, rows: [{ b: 1, a: "İ" }], nextCursor: null };
    expect(serializeKeSnapshotPage(page)).toBe(keCanonicalJson(page));
    expect(serializeKeSnapshotPage(page)).toBe('{"nextCursor":null,"rows":[{"a":"İ","b":1}],"table":"concept","tableRowOffset":0,"watermark":4}');
  });

  it("refuses a non-empty output directory before opening the snapshot transaction", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "w5e-out-"));
    try {
      fs.writeFileSync(path.join(dir, "page-000001.json"), "{}");
      const runner = watermarkRunner(1);
      await expect(exportKeAuthoringSnapshotToDirectory(runner, dir)).rejects.toThrow(/not empty/);
      expect(runner.queries).toEqual([]);
      expect(fs.readdirSync(path.dirname(dir)).filter((n) => n.startsWith(`${path.basename(dir)}.partial-`))).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("leaves nothing behind when the export fails mid-way", async () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), "w5e-fail-"));
    const target = path.join(parent, "snap");
    try {
      await expect(exportKeAuthoringSnapshotToDirectory(watermarkRunner(1), target)).rejects.toThrow(/unexpected query/);
      expect(fs.readdirSync(parent)).toEqual([]);
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  });
});
