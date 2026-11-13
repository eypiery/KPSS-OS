import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { KE_AUTHORING_OPS, type KeAuthoringOp } from "@kpss/contracts";

/**
 * W5-D2 (WAVE5_EXECUTION_BRIEF §4 "W5-D2") — the Knowledge Engine WRITE-PATH SCAN.
 *
 * Every Core KE write must commit together with its authoring fact (`runKeAuthoringOp`, `src/application/
 * ke-authoring-facts.ts`). This scan proves it statically and fails CLOSED on any new uncovered path:
 *
 *   1. WRITE SITES — every `.insert(`, `.update(`, `.delete(`, `.onConflictDoUpdate(` / `.onConflictDoNothing(` and every
 *      `execute(sql`…insert/update/delete…`)` in `src/repositories/knowledge-engine/drizzle/*.ts`, plus raw Drizzle /
 *      SQL writes on a database handle (`db`, `tx`, `executor`, `resolveExecutor()`) in the service layer.
 *   2. CALL GRAPH — built from the TypeScript AST of `src/services/knowledge-engine/**` and the drizzle repositories:
 *      `this.m()`, `this.field.m()` (the field's declared interface → every scanned class implementing it), typed
 *      parameters / locals, same-file and imported functions.
 *   3. CLOSED MAP — {@link KE_OP_METHODS}: every one of the 28 `KeAuthoringOp`s → the service method(s) that run it. The
 *      map must equal what the source does (each listed method wraps its body in `runKeAuthoringOp` — directly or via a
 *      class's private `authoringOp` wrapper that itself calls `runKeAuthoringOp` — with exactly that `op` literal, and no
 *      other method carries an op literal), and it must cover all 28 ops.
 *   4. REACHABILITY — from every PUBLIC service method NOT in the map, and from the part of every mapped method that runs
 *      OUTSIDE its op call, no write site may be reachable without first entering a mapped method (which emits — or joins
 *      — a fact). Any such path fails the scan with the full call chain.
 *   5. VALIDATION DECLARATION — every call to a repository method that inserts into `validation_result` sits inside a
 *      `recordValidationResultWrites(…)` call (the savepoint-safe by-id declaration the fact producer relies on).
 *   6. COMPOSITION — outside the scanned service / repository trees, only the composition root may import a KE drizzle
 *      repository (a module calling repository writes directly would bypass every op).
 *
 * EXCLUDED and documented (the scan proves they reach no write): `ReviewService.openSourceDefectEscalation` (log only),
 * the AI authoring pipeline (`DrizzleAiAuthoringService`, `src/services/knowledge-engine/ai/**`: writes nothing, not
 * wired), the read-only methods (`assertEntry`, `hasApprovedVersion`, `outcomeToNextStatus`, `determineReleaseType`,
 * `assertExitForVersion` — whose only write is the mapped `ValidationService.runForVersion`). Seeds / migrations are not
 * authoring ops (`validation_rule` is catalog data).
 *
 * The scan is proven to FAIL on injected uncovered paths (in-memory source mutations below).
 */

/** The CLOSED op → method map (`Class.method`). */
export const KE_OP_METHODS: Readonly<Record<KeAuthoringOp, readonly string[]>> = {
  "concept.create": ["DrizzleConceptService.create"],
  "concept.add_alias": ["DrizzleConceptService.addAlias"],
  "concept.rename": ["DrizzleConceptLifecycleService.rename"],
  "concept.merge": ["DrizzleConceptLifecycleService.merge"],
  "concept.split": ["DrizzleConceptLifecycleService.split"],
  "concept.deprecate": ["DrizzleConceptLifecycleService.deprecate"],
  "concept.redirect": ["DrizzleConceptLifecycleService.redirect"],
  "fact_node.create": ["DrizzleFactNodeService.create"],
  "fact_node.create_version": ["DrizzleFactNodeService.createVersion"],
  "fact_node.approve_version": ["DrizzleFactNodeService.approveVersion", "DrizzleReviewService.approveFactNodeVersion"],
  "fact_node.promote_version": ["DrizzleFactNodeService.promoteVersion"],
  "block.create": ["DrizzleBlockService.create"],
  "block.create_version": ["DrizzleBlockService.createVersion"],
  "block.promote_update_version": ["DrizzleBlockService.promoteUpdateVersion"],
  "lifecycle.transition": ["DrizzleLifecycleService.transition"],
  "page.compose": ["DrizzlePageService.compose"],
  "page.append_block": ["DrizzlePageService.appendBlock"],
  "edge.propose": ["DrizzleGraphService.proposeEdge"],
  "review.submit_outcome": ["DrizzleReviewService.submitOutcome"],
  "review.assert_exit": ["DrizzleReviewService.assertExit"],
  "validation.run": ["DrizzleValidationService.runForPhase", "DrizzleValidationService.runForVersion"],
  "governance.propose_rfc": ["DrizzleGovernanceService.proposeRfc"],
  "governance.advance_rfc_stage": ["DrizzleGovernanceService.advanceRfcStage"],
  "governance.record_adr": ["DrizzleGovernanceService.recordAdr"],
  "governance.grant_exception": ["DrizzleGovernanceService.grantException"],
  "governance.grant_override": ["DrizzleGovernanceService.grantOverride"],
  "governance.transfer_ownership": ["DrizzleGovernanceService.transferOwnership"],
  "governance.record_audit_log": ["DrizzleGovernanceService.recordAuditLog"],
};

const ROOT = path.resolve(__dirname, "../..");
const SERVICE_ROOT = "src/services/knowledge-engine";
const REPOSITORY_DIR = "src/repositories/knowledge-engine/drizzle";
/** The only modules outside the scanned trees that may import a KE drizzle repository (composition roots). */
const REPOSITORY_IMPORT_ALLOWLIST = new Set(["src/actions/knowledge-engine/wiring.ts"]);

const DRIZZLE_WRITE_METHODS = new Set(["insert", "update", "delete", "onConflictDoUpdate", "onConflictDoNothing"]);
const RAW_SQL_WRITE_RE = /\b(insert\s+into|update\s+[a-z_."]+\s+set|delete\s+from|truncate)\b/i;
const DB_HANDLE_NAMES = new Set(["db", "tx", "trx", "executor"]);
const DB_HANDLE_FACTORIES = new Set(["resolveExecutor", "currentAmbientKeTx"]);
const OP_RUNNERS = new Set(["runKeAuthoringOp", "authoringOp"]);

type Sources = ReadonlyMap<string, string>; // repo-relative posix path → source text

interface Unit {
  readonly id: string; // `Class.method` or `file#function`
  readonly file: string;
  readonly className: string | null;
  readonly node: ts.Node; // the function-like declaration
  readonly entry: boolean; // a public service method / exported service function
  readonly service: boolean;
}

interface ClassInfo {
  readonly name: string;
  readonly file: string;
  readonly implementsNames: readonly string[];
  readonly fields: ReadonlyMap<string, string>; // field → declared type name
  readonly methods: ReadonlyMap<string, Unit>;
}

interface WriteSite {
  readonly where: string;
  readonly table: string | null;
}

interface Model {
  readonly units: ReadonlyMap<string, Unit>;
  readonly classes: ReadonlyMap<string, ClassInfo>;
  readonly writes: ReadonlyMap<string, readonly WriteSite[]>;
  readonly sourceFiles: ReadonlyMap<string, ts.SourceFile>;
  readonly functionsByFile: ReadonlyMap<string, ReadonlyMap<string, Unit>>;
  readonly importsByFile: ReadonlyMap<string, ReadonlyMap<string, { file: string; name: string }>>;
}

function listTs(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (entry.name !== "__tests__") out.push(...listTs(rel));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") && !entry.name.endsWith(".d.ts")) {
      out.push(rel);
    }
  }
  return out;
}

export function loadScannedSources(): Map<string, string> {
  const files = [...listTs(SERVICE_ROOT), ...listTs(REPOSITORY_DIR).filter((f) => f.split("/").length === REPOSITORY_DIR.split("/").length + 1)];
  return new Map(files.map((f) => [f, readFileSync(path.join(ROOT, f), "utf8")]));
}

function isRepositoryFile(file: string): boolean {
  return file.startsWith(`${REPOSITORY_DIR}/`);
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return (ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined)?.some((m) => m.kind === kind) ?? false;
}

function line(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

/** The interface / class name a type annotation refers to (`Pick<X, …>` / `Readonly<X>` / `X | null` → `X`). */
function typeName(type: ts.TypeNode | undefined): string | null {
  if (!type) return null;
  if (ts.isUnionTypeNode(type)) {
    for (const member of type.types) {
      const name = typeName(member);
      if (name) return name;
    }
    return null;
  }
  if (ts.isTypeReferenceNode(type)) {
    const name = type.typeName.getText();
    if (["Pick", "Omit", "Readonly", "Partial", "Required"].includes(name) && type.typeArguments?.[0]) return typeName(type.typeArguments[0]);
    return name;
  }
  return null;
}

function resolveImport(fromFile: string, specifier: string): string | null {
  let target: string;
  if (specifier.startsWith("@/")) target = `src/${specifier.slice(2)}`;
  else if (specifier.startsWith(".")) target = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier));
  else return null;
  return target.endsWith(".ts") ? target : `${target}.ts`;
}

export function buildModel(sources: Sources): Model {
  const units = new Map<string, Unit>();
  const classes = new Map<string, ClassInfo>();
  const sourceFiles = new Map<string, ts.SourceFile>();
  const functionsByFile = new Map<string, Map<string, Unit>>();
  const importsByFile = new Map<string, Map<string, { file: string; name: string }>>();

  for (const [file, text] of sources) {
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
    sourceFiles.set(file, sf);
    const service = !isRepositoryFile(file);
    const functions = new Map<string, Unit>();
    const imports = new Map<string, { file: string; name: string }>();
    functionsByFile.set(file, functions);
    importsByFile.set(file, imports);

    for (const statement of sf.statements) {
      if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) && statement.importClause?.namedBindings) {
        const target = resolveImport(file, statement.moduleSpecifier.text);
        const bindings = statement.importClause.namedBindings;
        if (target && ts.isNamedImports(bindings)) {
          for (const el of bindings.elements) imports.set(el.name.text, { file: target, name: (el.propertyName ?? el.name).text });
        }
      }
      if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
        const unit: Unit = {
          id: `${file}#${statement.name.text}`,
          file,
          className: null,
          node: statement,
          entry: service && hasModifier(statement, ts.SyntaxKind.ExportKeyword),
          service,
        };
        functions.set(statement.name.text, unit);
        units.set(unit.id, unit);
      }
      if (ts.isVariableStatement(statement)) {
        for (const decl of statement.declarationList.declarations) {
          if (ts.isIdentifier(decl.name) && decl.initializer && (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))) {
            const unit: Unit = {
              id: `${file}#${decl.name.text}`,
              file,
              className: null,
              node: decl.initializer,
              entry: service && hasModifier(statement, ts.SyntaxKind.ExportKeyword),
              service,
            };
            functions.set(decl.name.text, unit);
            units.set(unit.id, unit);
          }
        }
      }
      if (ts.isClassDeclaration(statement) && statement.name) {
        const className = statement.name.text;
        const exported = hasModifier(statement, ts.SyntaxKind.ExportKeyword);
        const implementsNames: string[] = [];
        for (const clause of statement.heritageClauses ?? []) {
          for (const t of clause.types) implementsNames.push(t.expression.getText());
        }
        const fields = new Map<string, string>();
        const methods = new Map<string, Unit>();
        for (const member of statement.members) {
          if (ts.isConstructorDeclaration(member)) {
            for (const param of member.parameters) {
              const isField =
                hasModifier(param, ts.SyntaxKind.PrivateKeyword) ||
                hasModifier(param, ts.SyntaxKind.PublicKeyword) ||
                hasModifier(param, ts.SyntaxKind.ProtectedKeyword) ||
                hasModifier(param, ts.SyntaxKind.ReadonlyKeyword);
              const name = typeName(param.type);
              if (isField && ts.isIdentifier(param.name) && name) fields.set(param.name.text, name);
            }
          } else if (ts.isPropertyDeclaration(member) && ts.isIdentifier(member.name)) {
            const name = typeName(member.type);
            if (name) fields.set(member.name.text, name);
            if (member.initializer && (ts.isArrowFunction(member.initializer) || ts.isFunctionExpression(member.initializer))) {
              const unit: Unit = {
                id: `${className}.${member.name.text}`,
                file,
                className,
                node: member.initializer,
                entry: service && exported && !hasModifier(member, ts.SyntaxKind.PrivateKeyword) && !hasModifier(member, ts.SyntaxKind.ProtectedKeyword),
                service,
              };
              methods.set(member.name.text, unit);
              units.set(unit.id, unit);
            }
          } else if (ts.isMethodDeclaration(member) && member.body && (ts.isIdentifier(member.name) || ts.isPrivateIdentifier(member.name))) {
            const name = member.name.text;
            const unit: Unit = {
              id: `${className}.${name}`,
              file,
              className,
              node: member,
              entry:
                service &&
                exported &&
                !ts.isPrivateIdentifier(member.name) &&
                !hasModifier(member, ts.SyntaxKind.PrivateKeyword) &&
                !hasModifier(member, ts.SyntaxKind.ProtectedKeyword),
              service,
            };
            methods.set(name, unit);
            units.set(unit.id, unit);
          }
        }
        classes.set(className, { name: className, file, implementsNames, fields, methods });
      }
    }
  }

  // write sites
  const writes = new Map<string, WriteSite[]>();
  for (const unit of units.values()) {
    const sf = sourceFiles.get(unit.file)!;
    const sites: WriteSite[] = [];
    walk(unit.node, (node) => {
      if (!ts.isCallExpression(node)) return;
      const callee = node.expression;
      if (ts.isPropertyAccessExpression(callee)) {
        const method = callee.name.text;
        const receiver = callee.expression;
        const onDbHandle =
          (ts.isIdentifier(receiver) && DB_HANDLE_NAMES.has(receiver.text)) ||
          (ts.isCallExpression(receiver) && ts.isIdentifier(receiver.expression) && DB_HANDLE_FACTORIES.has(receiver.expression.text));
        if (DRIZZLE_WRITE_METHODS.has(method) && (isRepositoryFile(unit.file) || onDbHandle)) {
          const arg = node.arguments[0];
          sites.push({ where: `.${method}( at ${unit.file}:${line(sf, node)}`, table: arg && ts.isIdentifier(arg) ? arg.text : null });
        }
        if (method === "execute" && (isRepositoryFile(unit.file) || onDbHandle)) {
          const arg = node.arguments[0];
          if (arg && ts.isTaggedTemplateExpression(arg) && RAW_SQL_WRITE_RE.test(arg.template.getText())) {
            sites.push({ where: `execute(sql write) at ${unit.file}:${line(sf, node)}`, table: null });
          }
        }
      }
    });
    if (sites.length > 0) writes.set(unit.id, sites);
  }

  return { units, classes, writes, sourceFiles, functionsByFile, importsByFile };
}

function walk(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

/** Every scanned class that IS `name` or implements it. */
function classesFor(model: Model, name: string): ClassInfo[] {
  return [...model.classes.values()].filter((c) => c.name === name || c.implementsNames.includes(name));
}

/**
 * The declared type of identifier `id` from the nearest enclosing parameter / local; `local: false` when `id` is not a
 * local at all (a global such as `Promise`, an imported value): such a receiver is not a repository instance.
 */
function declaredTypeOf(id: ts.Identifier): { local: boolean; type: string | null } {
  for (let scope: ts.Node | undefined = id.parent; scope; scope = scope.parent) {
    if (ts.isFunctionLike(scope)) {
      for (const p of scope.parameters) if (ts.isIdentifier(p.name) && p.name.text === id.text) return { local: true, type: typeName(p.type) };
    }
    if (ts.isBlock(scope) || ts.isSourceFile(scope)) {
      for (const statement of scope.statements) {
        if (!ts.isVariableStatement(statement)) continue;
        for (const decl of statement.declarationList.declarations) {
          if (ts.isIdentifier(decl.name) && decl.name.text === id.text) return { local: true, type: typeName(decl.type) };
        }
      }
    }
  }
  return { local: false, type: null };
}

interface CallEdge {
  readonly call: ts.CallExpression;
  readonly targets: readonly string[];
  readonly unresolvedName: string | null;
}

/** The resolved call edges of the calls lexically inside `root` (nested closures included). */
function callsIn(model: Model, unit: Unit, root: ts.Node): CallEdge[] {
  const cls = unit.className ? model.classes.get(unit.className) : undefined;
  const edges: CallEdge[] = [];
  walk(root, (node) => {
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    const targets = new Set<string>();
    let unresolvedName: string | null = null;
    if (ts.isPropertyAccessExpression(callee)) {
      const method = callee.name.text;
      const receiver = callee.expression;
      let typeNames: string[] = [];
      if (receiver.kind === ts.SyntaxKind.ThisKeyword) {
        const own = cls?.methods.get(method);
        if (own) targets.add(own.id);
      } else if (ts.isPropertyAccessExpression(receiver) && receiver.expression.kind === ts.SyntaxKind.ThisKeyword) {
        const field = cls?.fields.get(receiver.name.text);
        if (field) typeNames = [field];
        else unresolvedName = method;
      } else if (ts.isIdentifier(receiver)) {
        const declared = declaredTypeOf(receiver);
        if (declared.type) typeNames = [declared.type];
        else if (declared.local) unresolvedName = method;
      } else {
        unresolvedName = method;
      }
      for (const t of typeNames) for (const c of classesFor(model, t)) {
        const m = c.methods.get(method);
        if (m) targets.add(m.id);
      }
    } else if (ts.isIdentifier(callee)) {
      const local = model.functionsByFile.get(unit.file)?.get(callee.text);
      if (local) targets.add(local.id);
      else {
        const imported = model.importsByFile.get(unit.file)?.get(callee.text);
        const fn = imported ? model.functionsByFile.get(imported.file)?.get(imported.name) : undefined;
        if (fn) targets.add(fn.id);
      }
    }
    edges.push({ call: node, targets: [...targets], unresolvedName });
  });
  return edges;
}

/** The op-runner calls (`runKeAuthoringOp(…)` / `this.authoringOp(…)`) directly in `unit` and their `op` literal. */
function opCallsOf(unit: Unit): { call: ts.CallExpression; op: string | null; via: string }[] {
  const found: { call: ts.CallExpression; op: string | null; via: string }[] = [];
  walk(unit.node, (node) => {
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : null;
    if (!name || !OP_RUNNERS.has(name)) return;
    const spec = node.arguments[0];
    let op: string | null = null;
    if (spec && ts.isObjectLiteralExpression(spec)) {
      for (const prop of spec.properties) {
        if (ts.isPropertyAssignment(prop) && prop.name.getText() === "op" && ts.isStringLiteralLike(prop.initializer)) op = prop.initializer.text;
      }
    }
    found.push({ call: node, op, via: name });
  });
  return found;
}

function isInside(node: ts.Node, ancestor: ts.Node): boolean {
  for (let n: ts.Node | undefined = node; n; n = n.parent) if (n === ancestor) return true;
  return false;
}

/** A call chain from `unitId` to a write site, IGNORING op coverage (diagnostics: proves the graph is connected). */
export function writePathIgnoringCoverage(model: Model, unitId: string, seen = new Set<string>()): string[] | null {
  if (seen.has(unitId)) return null;
  seen.add(unitId);
  const sites = model.writes.get(unitId);
  if (sites) return [unitId, `WRITE ${sites[0]!.where}`];
  const unit = model.units.get(unitId);
  if (!unit) return null;
  for (const edge of callsIn(model, unit, unit.node)) {
    for (const target of edge.targets) {
      const sub = writePathIgnoringCoverage(model, target, seen);
      if (sub) return [unitId, ...sub];
    }
  }
  return null;
}

export interface ScanReport {
  readonly violations: string[];
  readonly derivedOpMethods: Record<string, string[]>;
}

export function scanKeWritePaths(sources: Sources, opMethods: Readonly<Record<string, readonly string[]>> = KE_OP_METHODS): ScanReport {
  const model = buildModel(sources);
  const violations: string[] = [];

  // (3) the closed map equals the source
  const derived: Record<string, string[]> = {};
  for (const unit of model.units.values()) {
    for (const { op, via, call } of opCallsOf(unit)) {
      if (via === "runKeAuthoringOp" && unit.id.endsWith(".authoringOp")) continue; // the wrapper itself (op comes from its caller)
      if (op === null) {
        violations.push(`${unit.id}: ${via}(…) without an \`op\` string literal at ${unit.file}:${line(model.sourceFiles.get(unit.file)!, call)}`);
        continue;
      }
      if (via === "authoringOp") {
        const wrapper = unit.className ? model.classes.get(unit.className)?.methods.get("authoringOp") : undefined;
        if (!wrapper || !opCallsOf(wrapper).some((c) => c.via === "runKeAuthoringOp")) {
          violations.push(`${unit.id}: \`authoringOp\` is not a method of ${unit.className} that calls runKeAuthoringOp`);
        }
      }
      (derived[op] ??= []).push(unit.id);
    }
  }
  for (const op of Object.keys(derived)) derived[op]!.sort();
  for (const op of KE_AUTHORING_OPS) {
    const expected = [...(opMethods[op] ?? [])].sort();
    if (expected.length === 0) violations.push(`op ${op} has no method in the closed KE_OP_METHODS map`);
    if (JSON.stringify(derived[op] ?? []) !== JSON.stringify(expected)) {
      violations.push(`op ${op}: the closed map says [${expected.join(", ")}] but the source runs it in [${(derived[op] ?? []).join(", ")}]`);
    }
  }
  for (const op of Object.keys(derived)) {
    if (!(KE_AUTHORING_OPS as readonly string[]).includes(op)) violations.push(`unknown op literal ${op} in [${derived[op]!.join(", ")}]`);
  }
  // a mapped method COVERS its writes only if it really runs the mapped op (otherwise it is an ordinary entry)
  const covered = new Set<string>();
  for (const [op, methods] of Object.entries(opMethods)) {
    for (const method of methods) {
      const unit = model.units.get(method);
      if (!unit) violations.push(`mapped method ${method} does not exist`);
      else if (opCallsOf(unit).some((c) => c.op === op)) covered.add(method);
    }
  }

  // (4) reachability
  const memo = new Map<string, string[] | null>(); // unit → a path to a write (null = none)
  const visiting = new Set<string>();
  const pathToWrite = (unitId: string): string[] | null => {
    if (memo.has(unitId)) return memo.get(unitId)!;
    if (visiting.has(unitId)) return null;
    visiting.add(unitId);
    let result: string[] | null = null;
    const sites = model.writes.get(unitId);
    if (sites) result = [unitId, `WRITE ${sites[0]!.where}`];
    else {
      const unit = model.units.get(unitId)!;
      for (const edge of callsIn(model, unit, unit.node)) {
        for (const target of edge.targets) {
          if (covered.has(target)) continue;
          const sub = pathToWrite(target);
          if (sub) {
            result = [unitId, ...sub];
            break;
          }
        }
        if (result) break;
      }
    }
    visiting.delete(unitId);
    memo.set(unitId, result);
    return result;
  };
  const unresolvedRepoCalls = new Set<string>();
  const repoMethodNames = new Set(
    [...model.classes.values()].filter((c) => isRepositoryFile(c.file)).flatMap((c) => [...c.methods.keys()]),
  );

  for (const unit of model.units.values()) {
    if (!unit.service) continue;
    const edges = callsIn(model, unit, unit.node);
    for (const edge of edges) {
      if (edge.unresolvedName && repoMethodNames.has(edge.unresolvedName) && edge.targets.length === 0) {
        unresolvedRepoCalls.add(`${unit.id}: unresolved call .${edge.unresolvedName}(…) at ${unit.file}:${line(model.sourceFiles.get(unit.file)!, edge.call)}`);
      }
    }
    if (covered.has(unit.id)) {
      // only what runs OUTSIDE the op call
      const ops = opCallsOf(unit).map((o) => o.call);
      for (const edge of edges) {
        if (ops.some((op) => isInside(edge.call, op))) continue;
        for (const target of edge.targets) {
          if (covered.has(target)) continue;
          const p = pathToWrite(target);
          if (p) violations.push(`${unit.id} (outside its op call) → ${p.join(" → ")}`);
        }
      }
      if (model.writes.has(unit.id)) violations.push(`${unit.id} writes directly in the service: ${model.writes.get(unit.id)![0]!.where}`);
    } else if (unit.entry) {
      const p = pathToWrite(unit.id);
      if (p) violations.push(`uncovered entry ${p.join(" → ")}`);
    }
  }
  violations.push(...unresolvedRepoCalls);

  // (5) validation_result declarations
  const validationWriters = new Set([...model.writes].filter(([, sites]) => sites.some((s) => s.table === "validationResult")).map(([id]) => id));
  for (const unit of model.units.values()) {
    if (!unit.service) continue;
    for (const edge of callsIn(model, unit, unit.node)) {
      if (!edge.targets.some((t) => validationWriters.has(t))) continue;
      let declared = false;
      for (let n: ts.Node | undefined = edge.call.parent; n && n !== unit.node; n = n.parent) {
        if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "recordValidationResultWrites") declared = true;
      }
      if (!declared) {
        violations.push(
          `${unit.id}: validation_result write ${edge.targets.join("/")} at ${unit.file}:${line(model.sourceFiles.get(unit.file)!, edge.call)} is not inside recordValidationResultWrites(…)`,
        );
      }
    }
  }

  return { violations, derivedOpMethods: derived };
}

function repositoryImportersOutsideScannedTrees(): string[] {
  const offenders: string[] = [];
  const scan = (dir: string) => {
    for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === "__tests__") continue;
        scan(rel);
      } else if (/\.(ts|tsx|mjs)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
        if (rel.startsWith(`${SERVICE_ROOT}/`) || rel.startsWith("src/repositories/knowledge-engine/") || rel.startsWith("src/test/")) continue;
        const text = readFileSync(path.join(ROOT, rel), "utf8");
        const importsRepository = /from\s+["'][^"']*repositories\/knowledge-engine\/drizzle(?:\/[a-z-]+\.repository|\/index)?["']/.test(text);
        if (importsRepository && !REPOSITORY_IMPORT_ALLOWLIST.has(rel)) offenders.push(rel);
      }
    }
  };
  scan("src");
  scan("scripts");
  return offenders;
}

// ---------------------------------------------------------------------------------------------------------------------

describe("W5-D2 — Knowledge Engine write-path scan", () => {
  const sources = loadScannedSources();

  it("the closed op → method map covers all 28 KeAuthoringOps", () => {
    expect(KE_AUTHORING_OPS).toHaveLength(28);
    expect(Object.keys(KE_OP_METHODS).sort()).toEqual([...KE_AUTHORING_OPS].sort());
    for (const op of KE_AUTHORING_OPS) expect(KE_OP_METHODS[op].length, op).toBeGreaterThan(0);
  });

  it("is green: every KE write path is covered by its op, and the map equals the source", () => {
    const report = scanKeWritePaths(sources);
    expect(report.violations).toEqual([]);
    expect(Object.keys(report.derivedOpMethods).sort()).toEqual([...KE_AUTHORING_OPS].sort());
  });

  it("actually sees the write sites and the call graph (not vacuously green)", () => {
    const model = buildModel(sources);
    // every drizzle repository with a write has its write sites found
    for (const writer of [
      "DrizzleGovernanceRepository.appendAuditLog",
      "DrizzleGovernanceRepository.updateRfcStage",
      "DrizzleReviewRepository.append",
      "DrizzleValidationResultRepository.persist",
      "DrizzleValidationResultRepository.persistForVersion",
      "DrizzleConceptRepository.insert",
      "DrizzleBlockRepository.insertVersion",
    ]) {
      expect(model.writes.has(writer), writer).toBe(true);
    }
    expect(model.writes.size).toBeGreaterThanOrEqual(30);
    // the documented exclusions really reach no write
    const report = scanKeWritePaths(sources);
    expect(report.violations).toEqual([]);
    for (const excluded of [
      "DrizzleReviewService.openSourceDefectEscalation",
      "DrizzleReviewService.assertEntry",
      "DrizzleReviewService.hasApprovedVersion",
      "DrizzleAiAuthoringService.produce",
      "DrizzleGovernanceService.determineReleaseType",
    ]) {
      expect(model.units.get(excluded)?.entry, excluded).toBe(true);
      expect(writePathIgnoringCoverage(model, excluded), excluded).toBeNull();
    }
    // the call graph crosses service → service → repository through the declared interfaces (ignoring coverage):
    expect(writePathIgnoringCoverage(model, "DrizzleBlockService.promoteUpdateVersion")).toEqual(
      expect.arrayContaining(["DrizzleReviewService.assertExitForVersion", "DrizzleValidationService.runForVersion", "DrizzleValidationResultRepository.persistForVersion"]),
    );
    expect(writePathIgnoringCoverage(model, "DrizzleFactNodeService.approveVersion")).toEqual(
      expect.arrayContaining(["DrizzleReviewService.approveFactNodeVersion", "DrizzleReviewRepository.append"]),
    );
    expect(writePathIgnoringCoverage(model, "DrizzleGovernanceService.transferOwnership")).not.toBeNull();
    // ... and the assertExitForVersion entry is green only because its write goes through the mapped runForVersion
    expect(writePathIgnoringCoverage(model, "DrizzleReviewService.assertExitForVersion")).toEqual(
      expect.arrayContaining(["DrizzleValidationService.runForVersion"]),
    );
  });

  it("only the composition root imports a KE drizzle repository outside the scanned trees", () => {
    expect(repositoryImportersOutsideScannedTrees()).toEqual([]);
  });

  describe("fails closed on injected uncovered paths (in-memory source mutations)", () => {
    const GOV = "src/services/knowledge-engine/drizzle/governance.service.ts";
    const VALIDATION = "src/services/knowledge-engine/drizzle/validation.service.ts";
    const REVIEW = "src/services/knowledge-engine/drizzle/review.service.ts";

    function mutate(file: string, from: string, to: string): Map<string, string> {
      const copy = new Map(sources);
      const text = copy.get(file)!;
      expect(text.includes(from), `mutation anchor in ${file}`).toBe(true);
      copy.set(file, text.replace(from, to));
      return copy;
    }

    it("a new public service method that writes outside any op", () => {
      const mutated = mutate(
        GOV,
        "  /** Governance §17.1: boş fan-out",
        "  async leakAuditLog(entry: AuditLogEntry): Promise<void> {\n    await this.governanceRepo.appendAuditLog(entry);\n  }\n\n  /** Governance §17.1: boş fan-out",
      );
      const { violations } = scanKeWritePaths(mutated);
      expect(violations.some((v) => v.includes("uncovered entry DrizzleGovernanceService.leakAuditLog") && v.includes("DrizzleGovernanceRepository.appendAuditLog"))).toBe(true);
    });

    it("a mapped method that writes BEFORE its op call", () => {
      const mutated = mutate(
        GOV,
        "  async recordAuditLog(input: RecordAuditLogInput): Promise<AuditLogEntry> {\n",
        "  async recordAuditLog(input: RecordAuditLogInput): Promise<AuditLogEntry> {\n    await this.governanceRepo.appendAuditLog({ ...input, id: AuditLogId(randomUUID()), createdAt: new Date() });\n",
      );
      const { violations } = scanKeWritePaths(mutated);
      expect(violations.some((v) => v.startsWith("DrizzleGovernanceService.recordAuditLog (outside its op call)"))).toBe(true);
    });

    it("a writer whose op wrapper is removed (the map no longer matches the source, and the write is uncovered)", () => {
      const mutated = mutate(
        GOV,
        'return this.authoringOp({ op: "governance.record_audit_log", input: { ...input }, actor: { userId: input.actorId } }, async (fact) => {',
        "return (async (fact: KeAuthoringOpRecorder) => {",
      );
      const text = mutated.get(GOV)!.replace("      return entity;\n    });\n  }", "      return entity;\n    })(KE_NO_FACT_RECORDER);\n  }");
      mutated.set(GOV, text);
      const { violations } = scanKeWritePaths(mutated);
      expect(violations.some((v) => v.startsWith("op governance.record_audit_log"))).toBe(true);
      expect(violations.some((v) => v.includes("uncovered entry DrizzleGovernanceService.recordAuditLog"))).toBe(true);
    });

    it("a validation_result write that bypasses the savepoint-safe by-id declaration", () => {
      const mutated = mutate(
        VALIDATION,
        "await fact.recordValidationResultWrites(entityRef, () => this.validationResultRepo.persist(entityRef, result));",
        "await this.validationResultRepo.persist(entityRef, result);",
      );
      const { violations } = scanKeWritePaths(mutated);
      expect(violations.some((v) => v.includes("is not inside recordValidationResultWrites"))).toBe(true);
    });

    it("a raw SQL write on a database handle in a public service method", () => {
      const mutated = mutate(
        REVIEW,
        "  outcomeToNextStatus(outcome: ReviewOutcome)",
        '  async purge(): Promise<void> {\n    await resolveExecutor().execute(sql`delete from review_record where outcome = \'reject\'`);\n  }\n\n  outcomeToNextStatus(outcome: ReviewOutcome)',
      );
      const { violations } = scanKeWritePaths(mutated);
      expect(violations.some((v) => v.includes("uncovered entry DrizzleReviewService.purge") && v.includes("execute(sql write)"))).toBe(true);
    });

    it("an op literal carried by a method the closed map does not list", () => {
      const { violations } = scanKeWritePaths(sources, { ...KE_OP_METHODS, "governance.record_adr": ["DrizzleGovernanceService.proposeRfc"] });
      expect(violations.some((v) => v.startsWith("op governance.record_adr"))).toBe(true);
    });
  });
});
