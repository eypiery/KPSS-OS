import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export interface TouchedPresentationFile {
  readonly path: string;
  readonly baseContent: string | null;
  readonly headContent: string | null;
}

export interface FenceViolation {
  readonly file: string;
  readonly rule:
    | "FORBIDDEN_FILE_TOUCHED"
    | "ADDED_FENCED_IMPORT"
    | "REMOVED_FENCED_IMPORT"
    | "CALL_SITE_MISMATCH"
    | "SERVER_PRE_RETURN_CHANGED";
  readonly detail: string;
}

export interface PresentationFenceReport {
  readonly ok: boolean;
  readonly checkedFiles: readonly string[];
  readonly violations: readonly FenceViolation[];
}

export interface CallSiteRecord {
  readonly callee: string;
  readonly argCount: number | "jsx-action" | "hook-action";
  readonly enclosingFunction: string;
}

const FORBIDDEN_PATH_PATTERNS: readonly RegExp[] = [
  /(^|\/)(data|actions|dashboard-data)\.(ts|tsx)$/i,
  /^src\/actions\//,
  /^src\/app\/api\//,
  /^src\/app\/auth\//,
  /^src\/application\//,
  /^src\/lib\//,
  /^src\/db\//,
  /^services\//,
  /^packages\//,
  /^contracts\//,
];

const TEST_FILE_PATTERN = /(^|\/)__tests__\/|\.(test|spec)\.(ts|tsx|mts|cts)$/i;

export function normalizeFencePath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\.\//, "");
}

export function isDefaultPresentationPath(rawPath: string): boolean {
  const rel = normalizeFencePath(rawPath);
  if (TEST_FILE_PATTERN.test(rel)) {
    return false;
  }
  return rel.startsWith("src/app/") || rel.startsWith("src/components/");
}

export function isForbiddenPresentationPath(
  rawPath: string,
  options?: { allowFeatures?: boolean },
): boolean {
  const rel = normalizeFencePath(rawPath);
  if (FORBIDDEN_PATH_PATTERNS.some((re) => re.test(rel))) {
    return true;
  }
  if (!options?.allowFeatures && /^src\/features\//.test(rel)) {
    return true;
  }
  return false;
}

export function isFencedImportSpecifier(specifier: string): boolean {
  if (
    specifier === "@/lib" ||
    specifier.startsWith("@/lib/") ||
    specifier === "@/application" ||
    specifier.startsWith("@/application/") ||
    specifier === "@/actions" ||
    specifier.startsWith("@/actions/") ||
    specifier === "@/db" ||
    specifier.startsWith("@/db/")
  ) {
    return true;
  }
  if (specifier.startsWith(".")) {
    const cleaned = specifier.replace(/\.(ts|tsx|js|jsx|mts|mjs)$/, "");
    const base = cleaned.split("/").pop();
    return base === "data" || base === "actions" || base === "dashboard-data";
  }
  return false;
}

function isTsOrTsxFile(filePath: string): boolean {
  return /\.(ts|tsx|mts|cts)$/i.test(filePath);
}

function isServerComponentBoundaryFile(filePath: string): boolean {
  const rel = normalizeFencePath(filePath);
  return /(^|\/)page\.tsx$/.test(rel) || /(^|\/)\(app\)\/layout\.tsx$/.test(rel);
}

function parseTsSource(filePath: string, content: string): ts.SourceFile {
  const kind = filePath.toLowerCase().endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : ts.ScriptKind.TS;
  return ts.createSourceFile(filePath, content.replace(/\r\n/g, "\n"), ts.ScriptTarget.Latest, true, kind);
}

function hasUseClientDirective(sf: ts.SourceFile): boolean {
  for (const stmt of sf.statements) {
    if (!ts.isExpressionStatement(stmt)) break;
    if (!ts.isStringLiteralLike(stmt.expression)) break;
    if (stmt.expression.text === "use client") return true;
  }
  return false;
}

interface FencedBinding {
  readonly localName: string;
  readonly canonicalName: string;
  readonly isNamespace: boolean;
}

function collectFencedImportsAndBindings(sf: ts.SourceFile): {
  specifiers: Set<string>;
  bindings: Map<string, FencedBinding>;
} {
  const specifiers = new Set<string>();
  const bindings = new Map<string, FencedBinding>();

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text;
      if (isFencedImportSpecifier(spec)) {
        specifiers.add(spec);
        const clause = node.importClause;
        if (clause) {
          if (clause.name) {
            const localName = clause.name.text;
            bindings.set(localName, {
              localName,
              canonicalName: localName,
              isNamespace: false,
            });
          }
          if (clause.namedBindings) {
            if (ts.isNamespaceImport(clause.namedBindings)) {
              const localName = clause.namedBindings.name.text;
              bindings.set(localName, {
                localName,
                canonicalName: localName,
                isNamespace: true,
              });
            } else if (ts.isNamedImports(clause.namedBindings)) {
              for (const el of clause.namedBindings.elements) {
                const localName = el.name.text;
                const importedName = el.propertyName ? el.propertyName.text : localName;
                bindings.set(localName, {
                  localName,
                  canonicalName: importedName,
                  isNamespace: false,
                });
              }
            }
          }
        }
      }
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const spec = node.moduleSpecifier.text;
      if (isFencedImportSpecifier(spec)) {
        specifiers.add(spec);
      }
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length >= 1 &&
      ts.isStringLiteral(node.arguments[0]!)
    ) {
      const spec = node.arguments[0]!.text;
      if (isFencedImportSpecifier(spec)) {
        specifiers.add(spec);
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sf);
  return { specifiers, bindings };
}

function getPropertyNameText(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return null;
}

function getEnclosingFunctionName(node: ts.Node): string {
  let cur: ts.Node | undefined = node.parent;
  while (cur) {
    if (ts.isFunctionDeclaration(cur)) {
      if (cur.name) return cur.name.text;
      const isDefault = cur.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
      return isDefault ? "default" : "<anonymous>";
    }
    if (ts.isMethodDeclaration(cur)) {
      return getPropertyNameText(cur.name) ?? "<method>";
    }
    if (ts.isFunctionExpression(cur) || ts.isArrowFunction(cur)) {
      if (ts.isFunctionExpression(cur) && cur.name) return cur.name.text;
      const parent = cur.parent;
      if (parent && ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
        return parent.name.text;
      }
      if (parent && ts.isPropertyAssignment(parent)) {
        const propName = getPropertyNameText(parent.name);
        if (propName) return propName;
      }
      if (parent && ts.isExportAssignment(parent)) {
        return "default";
      }
      return "<anonymous>";
    }
    cur = cur.parent;
  }
  return "<module>";
}

function resolveBindingChain(
  expr: ts.Expression,
  bindings: ReadonlyMap<string, FencedBinding>,
  shadowedNames: ReadonlySet<string>,
): string | null {
  let target = expr;
  while (ts.isParenthesizedExpression(target) || ts.isAsExpression(target) || ts.isNonNullExpression(target)) {
    target = target.expression;
  }

  if (ts.isIdentifier(target)) {
    if (shadowedNames.has(target.text)) return null;
    const binding = bindings.get(target.text);
    return binding ? binding.canonicalName : null;
  }

  if (ts.isPropertyAccessExpression(target)) {
    const parts: string[] = [target.name.text];
    let root: ts.Expression = target.expression;
    while (ts.isPropertyAccessExpression(root)) {
      parts.unshift(root.name.text);
      root = root.expression;
    }
    if (ts.isIdentifier(root) && !shadowedNames.has(root.text)) {
      const binding = bindings.get(root.text);
      if (binding) {
        return `${binding.canonicalName}.${parts.join(".")}`;
      }
    }
  }

  return null;
}

function collectDeclaredNamesInPattern(name: ts.BindingName, out: Set<string>): void {
  if (ts.isIdentifier(name)) {
    out.add(name.text);
    return;
  }
  if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    for (const el of name.elements) {
      if (ts.isBindingElement(el)) {
        collectDeclaredNamesInPattern(el.name, out);
      }
    }
  }
}

function collectDirectScopeShadows(node: ts.Node): Set<string> {
  const shadows = new Set<string>();
  if (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node)
  ) {
    for (const param of node.parameters) {
      collectDeclaredNamesInPattern(param.name, shadows);
    }
  }
  if (ts.isBlock(node) || ts.isSourceFile(node)) {
    for (const stmt of node.statements) {
      if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          collectDeclaredNamesInPattern(decl.name, shadows);
        }
      } else if (ts.isFunctionDeclaration(stmt) && stmt.name) {
        shadows.add(stmt.name.text);
      }
    }
  }
  return shadows;
}

function collectFencedCallSites(
  sf: ts.SourceFile,
  bindings: ReadonlyMap<string, FencedBinding>,
): CallSiteRecord[] {
  const calls: CallSiteRecord[] = [];
  if (bindings.size === 0) return calls;

  const visit = (node: ts.Node, shadowed: Set<string>): void => {
    const localShadows = collectDirectScopeShadows(node);
    const nextShadowed =
      localShadows.size > 0 ? new Set([...shadowed, ...localShadows]) : shadowed;

    if (ts.isCallExpression(node)) {
      const resolvedCallee = resolveBindingChain(node.expression, bindings, nextShadowed);
      if (resolvedCallee) {
        calls.push({
          callee: resolvedCallee,
          argCount: node.arguments.length,
          enclosingFunction: getEnclosingFunctionName(node),
        });
      }

      if (
        ts.isIdentifier(node.expression) &&
        (node.expression.text === "useActionState" || node.expression.text === "useFormState") &&
        node.arguments.length >= 1
      ) {
        const actionArg = resolveBindingChain(node.arguments[0]!, bindings, nextShadowed);
        if (actionArg) {
          calls.push({
            callee: actionArg,
            argCount: "hook-action",
            enclosingFunction: getEnclosingFunctionName(node),
          });
        }
      }
    }

    if (ts.isJsxAttribute(node)) {
      const attrName = ts.isIdentifier(node.name) ? node.name.text : node.name.getText(sf);
      const opening = node.parent?.parent;
      const isFormActionAttr =
        attrName === "formAction" ||
        (attrName === "action" &&
          opening &&
          (ts.isJsxOpeningElement(opening) || ts.isJsxSelfClosingElement(opening)) &&
          opening.tagName.getText(sf) === "form");

      if (isFormActionAttr && node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression) {
        const resolvedAction = resolveBindingChain(node.initializer.expression, bindings, nextShadowed);
        if (resolvedAction) {
          calls.push({
            callee: resolvedAction,
            argCount: "jsx-action",
            enclosingFunction: getEnclosingFunctionName(node),
          });
        }
      }
    }

    ts.forEachChild(node, (child) => visit(child, nextShadowed));
  };

  visit(sf, new Set<string>());
  return calls;
}

function callSiteKey(c: CallSiteRecord): string {
  return `${c.callee}(${String(c.argCount)})@${c.enclosingFunction}`;
}

function countMultiset(items: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(item, (counts.get(item) ?? 0) + 1);
  }
  return counts;
}

function findDefaultExportFunctionBody(sf: ts.SourceFile): ts.Block | null {
  const namedFunctions = new Map<string, ts.Block>();
  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name && stmt.body) {
      namedFunctions.set(stmt.name.text, stmt.body);
      const isDefault = stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
      if (isDefault) return stmt.body;
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (
          ts.isIdentifier(decl.name) &&
          decl.initializer &&
          (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer)) &&
          ts.isBlock(decl.initializer.body)
        ) {
          namedFunctions.set(decl.name.text, decl.initializer.body);
        }
      }
    }
  }

  for (const stmt of sf.statements) {
    if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
      const expr = stmt.expression;
      if ((ts.isArrowFunction(expr) || ts.isFunctionExpression(expr)) && ts.isBlock(expr.body)) {
        return expr.body;
      }
      if (ts.isIdentifier(expr)) {
        return namedFunctions.get(expr.text) ?? null;
      }
    }
  }
  return null;
}

function isJsxReturnExpression(expr: ts.Expression): boolean {
  let target = expr;
  while (ts.isParenthesizedExpression(target)) {
    target = target.expression;
  }
  return (
    ts.isJsxElement(target) ||
    ts.isJsxSelfClosingElement(target) ||
    ts.isJsxFragment(target)
  );
}

function isSingleJsxReturnBlock(stmt: ts.Statement): boolean {
  if (!ts.isBlock(stmt) || stmt.statements.length !== 1) return false;
  const only = stmt.statements[0]!;
  return ts.isReturnStatement(only) && Boolean(only.expression && isJsxReturnExpression(only.expression));
}

function normalizeServerStatement(stmt: ts.Statement, sf: ts.SourceFile): string {
  if (ts.isReturnStatement(stmt)) {
    if (stmt.expression && isJsxReturnExpression(stmt.expression)) {
      return "return <JSX>;";
    }
    return stmt.getText(sf).replace(/\s+/g, " ").trim();
  }

  if (ts.isBlock(stmt)) {
    const inner = stmt.statements.map((s) => normalizeServerStatement(s, sf)).join(" ");
    return inner.length > 0 ? `{ ${inner} }` : "{ }";
  }

  if (ts.isIfStatement(stmt)) {
    const cond = stmt.expression.getText(sf).replace(/\s+/g, " ").trim();
    const thenPart = isSingleJsxReturnBlock(stmt.thenStatement)
      ? "{ return <JSX>; }"
      : ts.isReturnStatement(stmt.thenStatement) &&
          stmt.thenStatement.expression &&
          isJsxReturnExpression(stmt.thenStatement.expression)
        ? "{ return <JSX>; }"
        : normalizeServerStatement(stmt.thenStatement, sf);
    let elsePart = "";
    if (stmt.elseStatement) {
      const normalizedElse = isSingleJsxReturnBlock(stmt.elseStatement)
        ? "{ return <JSX>; }"
        : ts.isReturnStatement(stmt.elseStatement) &&
            stmt.elseStatement.expression &&
            isJsxReturnExpression(stmt.elseStatement.expression)
          ? "{ return <JSX>; }"
          : normalizeServerStatement(stmt.elseStatement, sf);
      elsePart = ` else ${normalizedElse}`;
    }
    return `if (${cond}) ${thenPart}${elsePart}`;
  }

  if (ts.isTryStatement(stmt)) {
    const tryPart = normalizeServerStatement(stmt.tryBlock, sf);
    const catchPart = stmt.catchClause
      ? ` catch${
          stmt.catchClause.variableDeclaration
            ? ` (${stmt.catchClause.variableDeclaration.getText(sf).replace(/\s+/g, " ").trim()})`
            : ""
        } ${normalizeServerStatement(stmt.catchClause.block, sf)}`
      : "";
    const finallyPart = stmt.finallyBlock
      ? ` finally ${normalizeServerStatement(stmt.finallyBlock, sf)}`
      : "";
    return `try ${tryPart}${catchPart}${finallyPart}`;
  }

  return stmt.getText(sf).replace(/\s+/g, " ").trim();
}

export function extractPreReturnStatements(filePath: string, content: string): string[] | null {
  const sf = parseTsSource(filePath, content);
  if (hasUseClientDirective(sf)) return null;
  const body = findDefaultExportFunctionBody(sf);
  if (!body) return null;

  const out: string[] = [];
  for (const stmt of body.statements) {
    if (ts.isReturnStatement(stmt)) break;
    out.push(normalizeServerStatement(stmt, sf));
  }
  return out;
}

/**
 * Evaluates D-FP-7 presentation fence rules on a list of touched files with
 * their base and head contents. Pure and deterministic — usable in unit tests
 * without touching git or disk.
 */
export function evaluatePresentationFence(options: {
  files: readonly TouchedPresentationFile[];
  allowFeatures?: boolean;
}): PresentationFenceReport {
  const violations: FenceViolation[] = [];
  const checkedFiles: string[] = [];

  for (const entry of options.files) {
    const filePath = normalizeFencePath(entry.path);
    checkedFiles.push(filePath);

    if (isForbiddenPresentationPath(filePath, { allowFeatures: options.allowFeatures })) {
      violations.push({
        file: filePath,
        rule: "FORBIDDEN_FILE_TOUCHED",
        detail: `Presentation slices may not modify "${filePath}" (D-FP-7).`,
      });
      continue;
    }

    if (!isTsOrTsxFile(filePath)) {
      continue;
    }

    const baseText = entry.baseContent ?? "";
    const headText = entry.headContent ?? "";

    const baseSf = parseTsSource(filePath, baseText);
    const headSf = parseTsSource(filePath, headText);

    // (a) Fenced import specifier set equality
    const baseData = collectFencedImportsAndBindings(baseSf);
    const headData = collectFencedImportsAndBindings(headSf);

    for (const spec of headData.specifiers) {
      if (!baseData.specifiers.has(spec)) {
        violations.push({
          file: filePath,
          rule: "ADDED_FENCED_IMPORT",
          detail: `Added fenced import specifier "${spec}" (D-FP-7 check a).`,
        });
      }
    }
    for (const spec of baseData.specifiers) {
      if (!headData.specifiers.has(spec)) {
        violations.push({
          file: filePath,
          rule: "REMOVED_FENCED_IMPORT",
          detail: `Removed fenced import specifier "${spec}" (D-FP-7 check a).`,
        });
      }
    }

    // (b) Fenced call-site multiset equality
    const baseCalls = collectFencedCallSites(baseSf, baseData.bindings).map(callSiteKey);
    const headCalls = collectFencedCallSites(headSf, headData.bindings).map(callSiteKey);
    const baseCounts = countMultiset(baseCalls);
    const headCounts = countMultiset(headCalls);
    const allKeys = new Set([...baseCounts.keys(), ...headCounts.keys()]);

    for (const key of [...allKeys].sort()) {
      const bCount = baseCounts.get(key) ?? 0;
      const hCount = headCounts.get(key) ?? 0;
      if (bCount !== hCount) {
        violations.push({
          file: filePath,
          rule: "CALL_SITE_MISMATCH",
          detail: `Call-site multiset changed for ${key}: base=${bCount}, head=${hCount} (D-FP-7 check b).`,
        });
      }
    }

    // (c) Server-component statements before first `return` in page.tsx & (app)/layout.tsx
    if (isServerComponentBoundaryFile(filePath) && entry.baseContent !== null && entry.headContent !== null) {
      const basePre = extractPreReturnStatements(filePath, entry.baseContent);
      const headPre = extractPreReturnStatements(filePath, entry.headContent);
      if (basePre !== null || headPre !== null) {
        const baseSerialized = JSON.stringify(basePre ?? []);
        const headSerialized = JSON.stringify(headPre ?? []);
        if (baseSerialized !== headSerialized) {
          violations.push({
            file: filePath,
            rule: "SERVER_PRE_RETURN_CHANGED",
            detail: `Server component statements before first return changed in "${filePath}" (D-FP-7).`,
          });
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    checkedFiles,
    violations,
  };
}

function readGitFileOrNull(repoRoot: string, baseRef: string, relPath: string): string | null {
  try {
    return execFileSync("git", ["show", `${baseRef}:${relPath}`], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    return null;
  }
}

function readWorkingFileOrNull(repoRoot: string, relPath: string): string | null {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath, "utf8");
}

function listChangedPathsAgainstBase(repoRoot: string, baseRef: string): string[] {
  const diffOut = execFileSync("git", ["diff", "--name-only", baseRef], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const untrackedOut = execFileSync("git", ["ls-files", "--others", "--exclude-standard"], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const merged = new Set<string>();
  for (const line of [...diffOut.split(/\r?\n/), ...untrackedOut.split(/\r?\n/)]) {
    const trimmed = normalizeFencePath(line.trim());
    if (trimmed) merged.add(trimmed);
  }
  return [...merged].sort();
}

function runCli(argv: readonly string[]): number {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  let baseRef = "HEAD";
  let explicitFiles: string[] | null = null;
  let allowFeatures = false;
  let includeAll = false;
  let jsonOutput = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--base" && argv[i + 1]) {
      baseRef = argv[++i]!;
    } else if ((arg === "--files" || arg === "--paths") && argv[i + 1]) {
      const parsed = argv[++i]!
        .split(",")
        .map((s) => normalizeFencePath(s.trim()))
        .filter(Boolean);
      explicitFiles = explicitFiles ? [...explicitFiles, ...parsed] : parsed;
    } else if (arg === "--allow-features") {
      allowFeatures = true;
    } else if (arg === "--all") {
      includeAll = true;
    } else if (arg === "--json") {
      jsonOutput = true;
    }
  }

  const changedPaths = explicitFiles
    ? explicitFiles
    : listChangedPathsAgainstBase(repoRoot, baseRef).filter((rel) =>
        includeAll ? true : isDefaultPresentationPath(rel),
      );
  const files: TouchedPresentationFile[] = changedPaths.map((rel) => ({
    path: rel,
    baseContent: readGitFileOrNull(repoRoot, baseRef, rel),
    headContent: readWorkingFileOrNull(repoRoot, rel),
  }));

  const report = evaluatePresentationFence({ files, allowFeatures });

  if (jsonOutput) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else if (report.ok) {
    process.stdout.write(
      `[presentation-fence] PASS (${report.checkedFiles.length} file(s) checked against ${baseRef})\n`,
    );
  } else {
    process.stderr.write(
      `[presentation-fence] FAIL (${report.violations.length} violation(s) in ${report.checkedFiles.length} file(s))\n`,
    );
    for (const v of report.violations) {
      process.stderr.write(`  - [${v.rule}] ${v.file}: ${v.detail}\n`);
    }
  }

  return report.ok ? 0 : 1;
}

const isEntrypoint =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  process.exitCode = runCli(process.argv.slice(2));
}
