/**
 * W13-DK (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-5, §4 W13-DK) — Pure topological drop-plan
 * solver and SQL text renderer.
 *
 * Has ZERO database imports (`postgres`, `pg`, `drizzle-orm` are forbidden here).
 * Never executes any SQL; emits 0051-style dry-run SQL text only.
 */

export type DropObjectKind = "table" | "view";

export interface DropPlanNode {
  readonly kind: DropObjectKind;
  readonly schema: string;
  readonly name: string;
  readonly qualifiedName: string;
  readonly triggers: readonly string[];
}

export interface DropDependencyEdge {
  /** Dependent object that must be dropped BEFORE `referenced`. */
  readonly dependent: string;
  /** Referenced object that depends on `dependent` being dropped first. */
  readonly referenced: string;
  readonly reason?: string;
}

export interface DropPlanStep {
  readonly level: number;
  readonly kind: DropObjectKind;
  readonly schema: string;
  readonly name: string;
  readonly qualifiedName: string;
  readonly triggers: readonly string[];
  readonly sql: string;
}

export interface DropPlanResult {
  readonly order: readonly string[];
  readonly levels: readonly (readonly DropPlanStep[])[];
  readonly steps: readonly DropPlanStep[];
  readonly sqlText: string;
}

export class DropPlanCycleError extends Error {
  readonly exitCode = 3 as const;
  readonly code = "CYCLE" as const;

  constructor(readonly remainingNodes: readonly string[]) {
    super(`CYCLE: dependency cycle prevents topological drop ordering among: ${remainingNodes.join(", ")}`);
    this.name = "DropPlanCycleError";
  }
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

function quoteQualified(schema: string, name: string): string {
  return `${quoteIdentifier(schema)}.${quoteIdentifier(name)}`;
}

function compareStepsInLevel(a: DropPlanNode, b: DropPlanNode): number {
  if (a.kind !== b.kind) {
    return a.kind === "table" ? -1 : 1;
  }
  return a.qualifiedName < b.qualifiedName ? -1 : a.qualifiedName > b.qualifiedName ? 1 : 0;
}

export function renderDropStatement(node: DropPlanNode): string {
  const qualified = quoteQualified(node.schema, node.name);
  const lines: string[] = [];
  if (node.kind === "table" && node.triggers.length > 0) {
    const sortedTriggers = [...node.triggers].sort();
    lines.push(`-- Triggers on ${node.qualifiedName}: ${sortedTriggers.join(", ")}`);
    for (const trig of sortedTriggers) {
      lines.push(`DROP TRIGGER IF EXISTS ${quoteIdentifier(trig)} ON ${qualified} RESTRICT;`);
    }
  }
  const keyword = node.kind === "view" ? "VIEW" : "TABLE";
  lines.push(`DROP ${keyword} IF EXISTS ${qualified} RESTRICT;`);
  return lines.join("\n");
}

/**
 * Computes topological drop levels (dependents first) using Kahn's algorithm.
 * Tie-break within each level: `table` before `view`, then schema-qualified name ascending.
 * Throws {@link DropPlanCycleError} (exitCode 3, code "CYCLE") on any multi-node cycle.
 */
export function buildDropPlan(
  rawNodes: readonly DropPlanNode[],
  rawEdges: readonly DropDependencyEdge[],
): DropPlanResult {
  const nodeMap = new Map<string, DropPlanNode>();
  for (const node of rawNodes) {
    nodeMap.set(node.qualifiedName, {
      ...node,
      triggers: [...node.triggers].sort(),
    });
  }

  // Number of dependents that must be dropped before `referenced` can be dropped.
  const inDegree = new Map<string, number>();
  // Map from dependent -> set of referenced nodes it unblocks once dropped.
  const unblocks = new Map<string, Set<string>>();

  for (const key of nodeMap.keys()) {
    inDegree.set(key, 0);
    unblocks.set(key, new Set());
  }

  for (const edge of rawEdges) {
    if (edge.dependent === edge.referenced) continue; // ignore self-referential FKs
    if (!nodeMap.has(edge.dependent) || !nodeMap.has(edge.referenced)) continue;
    const targets = unblocks.get(edge.dependent)!;
    if (!targets.has(edge.referenced)) {
      targets.add(edge.referenced);
      inDegree.set(edge.referenced, (inDegree.get(edge.referenced) ?? 0) + 1);
    }
  }

  let frontier: DropPlanNode[] = [];
  for (const [key, deg] of inDegree.entries()) {
    if (deg === 0) {
      frontier.push(nodeMap.get(key)!);
    }
  }
  frontier.sort(compareStepsInLevel);

  const levels: DropPlanStep[][] = [];
  const steps: DropPlanStep[] = [];
  let level = 0;

  while (frontier.length > 0) {
    const levelSteps: DropPlanStep[] = [];
    const nextFrontier: DropPlanNode[] = [];

    for (const node of frontier) {
      const sql = renderDropStatement(node);
      const step: DropPlanStep = {
        level,
        kind: node.kind,
        schema: node.schema,
        name: node.name,
        qualifiedName: node.qualifiedName,
        triggers: node.triggers,
        sql,
      };
      levelSteps.push(step);
      steps.push(step);

      for (const referenced of unblocks.get(node.qualifiedName) ?? []) {
        const nextDeg = (inDegree.get(referenced) ?? 0) - 1;
        inDegree.set(referenced, nextDeg);
        if (nextDeg === 0) {
          nextFrontier.push(nodeMap.get(referenced)!);
        }
      }
    }

    levels.push(levelSteps);
    nextFrontier.sort(compareStepsInLevel);
    frontier = nextFrontier;
    level += 1;
  }

  if (steps.length !== nodeMap.size) {
    const processed = new Set(steps.map((s) => s.qualifiedName));
    const remaining = [...nodeMap.keys()].filter((k) => !processed.has(k)).sort();
    throw new DropPlanCycleError(remaining);
  }

  const header = [
    "-- W13-DK dry-run topological drop plan (0051-style; NOT EXECUTED)",
    `-- Objects: ${steps.length} | Levels: ${levels.length}`,
    "",
  ];
  const body: string[] = [];
  for (const lvl of levels) {
    body.push(`-- === Level ${lvl[0].level} ===`);
    for (const step of lvl) {
      body.push(step.sql);
    }
    body.push("");
  }

  return {
    order: steps.map((s) => s.qualifiedName),
    levels,
    steps,
    sqlText: [...header, ...body].join("\n"),
  };
}
