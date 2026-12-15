/**
 * W13-DK (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-5, §4 W13-DK) — Topological drop-plan generator.
 *
 * Connects ONLY to local `w13_scratch_*` databases inside `BEGIN TRANSACTION READ ONLY`.
 * Reads `pg_constraint`, `pg_depend`, `pg_views`, and `pg_trigger` and renders a 0051-style
 * SQL plan via `drop-plan-render.ts` without ever executing DDL.
 *
 * Usage:
 *   npx tsx scripts/w13/drop-plan.ts --tables a,b,c [--admin-url <url>] [--out <path>] [--json]
 */

import fs from "node:fs";
import path from "node:path";
import type { TransactionSql } from "postgres";
import {
  buildDropPlan,
  DropPlanCycleError,
  type DropDependencyEdge,
  type DropPlanNode,
  type DropPlanResult,
} from "./drop-plan-render";
import {
  resolveScratchUrlFromArgsAndEnv,
  runWithReadOnlyScratch,
  ScratchGuardError,
} from "./scratch-guard";

export interface ParsedDropTarget {
  readonly schema: string;
  readonly name: string;
  readonly qualifiedName: string;
}

export function parseTableTarget(raw: string): ParsedDropTarget {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Empty table specification in --tables");
  }
  const parts = trimmed.split(".");
  if (parts.length === 1) {
    return { schema: "public", name: parts[0], qualifiedName: `public.${parts[0]}` };
  }
  if (parts.length === 2 && parts[0] && parts[1]) {
    return { schema: parts[0], name: parts[1], qualifiedName: `${parts[0]}.${parts[1]}` };
  }
  throw new Error(`Invalid table name '${trimmed}'; expected <table> or <schema>.<table>`);
}

export interface DropPlanOptions {
  readonly tables: readonly string[];
  readonly adminUrl?: string;
}

export async function generateDropPlanFromScratch(options: DropPlanOptions): Promise<DropPlanResult> {
  if (options.tables.length === 0) {
    throw new Error("At least one table must be specified via --tables");
  }
  const requestedTargets = options.tables.map(parseTableTarget);
  const requestedQualified = requestedTargets.map((t) => t.qualifiedName);

  return runWithReadOnlyScratch({ adminUrl: options.adminUrl }, async (tx) => {
    return buildDropPlanInReadOnlyTx(tx, requestedQualified);
  });
}

export async function buildDropPlanInReadOnlyTx(
  tx: TransactionSql,
  requestedQualified: readonly string[],
): Promise<DropPlanResult> {
  // 1. Resolve requested tables/views from pg_class + pg_namespace
  const baseClasses = await tx<
    { oid: number; schema: string; name: string; relkind: string; qualified_name: string }[]
  >`
    SELECT
      c.oid::int AS oid,
      n.nspname AS schema,
      c.relname AS name,
      c.relkind::text AS relkind,
      (n.nspname || '.' || c.relname) AS qualified_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p', 'v', 'm')
      AND (n.nspname || '.' || c.relname) = ANY(${requestedQualified})
  `;

  const byOid = new Map<number, { oid: number; schema: string; name: string; kind: "table" | "view"; qualifiedName: string }>();
  for (const row of baseClasses) {
    byOid.set(row.oid, {
      oid: Number(row.oid),
      schema: row.schema,
      name: row.name,
      kind: row.relkind === "v" || row.relkind === "m" ? "view" : "table",
      qualifiedName: row.qualified_name,
    });
  }

  // 2. Discover views from pg_views + pg_depend that depend on any included object (transitively)
  let discoveredNew = true;
  const edges: DropDependencyEdge[] = [];
  const edgeKeys = new Set<string>();
  const addEdge = (dependent: string, referenced: string, reason: string) => {
    const key = `${dependent}->${referenced}`;
    if (!edgeKeys.has(key)) {
      edgeKeys.add(key);
      edges.push({ dependent, referenced, reason });
    }
  };

  while (discoveredNew) {
    discoveredNew = false;
    const currentOids = [...byOid.keys()];
    if (currentOids.length === 0) break;

    const viewDepRows = await tx<
      {
        view_oid: number;
        view_schema: string;
        view_name: string;
        ref_oid: number;
      }[]
    >`
      SELECT DISTINCT
        v.oid::int AS view_oid,
        nv.nspname AS view_schema,
        v.relname AS view_name,
        d.refobjid::int AS ref_oid
      FROM pg_depend d
      JOIN pg_rewrite r ON d.classid = 'pg_rewrite'::regclass AND d.objid = r.oid
      JOIN pg_class v ON v.oid = r.ev_class
      JOIN pg_namespace nv ON nv.oid = v.relnamespace
      JOIN pg_views pv ON pv.schemaname = nv.nspname AND pv.viewname = v.relname
      WHERE d.refclassid = 'pg_class'::regclass
        AND d.deptype IN ('n', 'a')
        AND v.relkind IN ('v', 'm')
        AND r.ev_class <> d.refobjid
        AND d.refobjid = ANY(${currentOids})
    `;

    for (const row of viewDepRows) {
      const viewOid = Number(row.view_oid);
      const refOid = Number(row.ref_oid);
      if (!byOid.has(viewOid)) {
        byOid.set(viewOid, {
          oid: viewOid,
          schema: row.view_schema,
          name: row.view_name,
          kind: "view",
          qualifiedName: `${row.view_schema}.${row.view_name}`,
        });
        discoveredNew = true;
      }
      const viewObj = byOid.get(viewOid)!;
      const refObj = byOid.get(refOid);
      if (refObj) {
        addEdge(viewObj.qualifiedName, refObj.qualifiedName, "pg_depend(view)");
      }
    }
  }

  const allOids = [...byOid.keys()];
  if (allOids.length === 0) {
    return buildDropPlan([], []);
  }

  // 3. Read FK dependencies from pg_constraint
  const fkRows = await tx<
    {
      child_oid: number;
      parent_oid: number;
      conname: string;
    }[]
  >`
    SELECT
      conrelid::int AS child_oid,
      confrelid::int AS parent_oid,
      conname
    FROM pg_constraint
    WHERE contype = 'f'
      AND conrelid = ANY(${allOids})
      AND confrelid = ANY(${allOids})
  `;

  for (const fk of fkRows) {
    const child = byOid.get(Number(fk.child_oid));
    const parent = byOid.get(Number(fk.parent_oid));
    if (child && parent) {
      addEdge(child.qualifiedName, parent.qualifiedName, `pg_constraint(${fk.conname})`);
    }
  }

  // 4. Read user triggers from pg_trigger
  const triggerRows = await tx<
    {
      rel_oid: number;
      tgname: string;
    }[]
  >`
    SELECT
      tgrelid::int AS rel_oid,
      tgname
    FROM pg_trigger
    WHERE NOT tgisinternal
      AND tgrelid = ANY(${allOids})
  `;

  const triggersByOid = new Map<number, string[]>();
  for (const row of triggerRows) {
    const relOid = Number(row.rel_oid);
    const list = triggersByOid.get(relOid) ?? [];
    list.push(row.tgname);
    triggersByOid.set(relOid, list);
  }

  const nodes: DropPlanNode[] = [...byOid.values()].map((obj) => ({
    kind: obj.kind,
    schema: obj.schema,
    name: obj.name,
    qualifiedName: obj.qualifiedName,
    triggers: triggersByOid.get(obj.oid) ?? [],
  }));

  return buildDropPlan(nodes, edges);
}

function parseCliArgs(argv: readonly string[]): {
  tables: string[];
  adminUrl: string | undefined;
  outPath: string | undefined;
  json: boolean;
} {
  const tables: string[] = [];
  let outPath: string | undefined;
  let json = false;
  const adminUrl = resolveScratchUrlFromArgsAndEnv(argv);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--tables" && i + 1 < argv.length) {
      tables.push(...argv[i + 1].split(",").map((s) => s.trim()).filter(Boolean));
      i += 1;
    } else if (arg.startsWith("--tables=")) {
      tables.push(...arg.slice("--tables=".length).split(",").map((s) => s.trim()).filter(Boolean));
    } else if (arg === "--out" && i + 1 < argv.length) {
      outPath = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--out=")) {
      outPath = arg.slice("--out=".length);
    } else if (arg === "--json") {
      json = true;
    }
  }

  return { tables, adminUrl, outPath, json };
}

async function main(): Promise<void> {
  const cli = parseCliArgs(process.argv.slice(2));
  const result = await generateDropPlanFromScratch({
    tables: cli.tables,
    adminUrl: cli.adminUrl,
  });
  const output = cli.json ? `${JSON.stringify(result, null, 2)}\n` : result.sqlText;
  if (cli.outPath) {
    const resolved = path.resolve(cli.outPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, output, "utf-8");
  } else {
    process.stdout.write(output);
  }
}

const isDirectEntry =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]).replace(/\\/g, "/").endsWith("/scripts/w13/drop-plan.ts");

if (isDirectEntry) {
  main().catch((err: unknown) => {
    if (err instanceof ScratchGuardError || err instanceof DropPlanCycleError) {
      process.stderr.write(`${err.message}\n`);
      process.exit(err.exitCode);
    }
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
