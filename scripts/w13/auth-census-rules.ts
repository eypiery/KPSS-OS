/**
 * W13-C1 (`WAVE13_EXECUTION_BRIEF.md` §4 W13-C1) — AST auth-census rules and baseline verifier.
 *
 * Rules (comments never count):
 *   - `LIT_SERVICE_AUTH`: string or no-substitution template literal equal to `x-service-auth` (case-insensitive)
 *   - `LIT_SERVICE_ROLE`: string/template literal or identifier matching `service_role` / `SERVICE_ROLE`
 *     (including `SUPABASE_SERVICE_ROLE`)
 *   - `LIT_USER_ID`: string or no-substitution template literal equal to `x-user-id` (case-insensitive)
 *   - `SYM_SERVICE_AUTH`: identifier reference (import specifier or use) to shared service-auth helpers
 *     outside their defining modules
 *   - `RPT_USERID_DELEGATION`: report-only (never ratcheted) — files matching `SYM_SERVICE_AUTH` that also
 *     declare or accept a request shape with a `userId` property (interface/type members or zod object keys)
 */

import ts from "typescript";

export const AUTH_CENSUS_RULES = [
  "LIT_SERVICE_AUTH",
  "LIT_SERVICE_ROLE",
  "LIT_USER_ID",
  "SYM_SERVICE_AUTH",
] as const;

export type AuthCensusRuleId = (typeof AUTH_CENSUS_RULES)[number];

export const AUTH_CENSUS_CLASSES = [
  "RUNTIME",
  "AUTH_LIBRARY",
  "REDACTION_LIST",
  "GOVERNANCE_TOOLING",
  "FIXTURE",
  "PRIVILEGED_CANDIDATE",
] as const;

export type AuthCensusBaselineClass = (typeof AUTH_CENSUS_CLASSES)[number];

export const SERVICE_AUTH_CORE_MODULE = "packages/service-core/src/service-auth.ts";
export const CORE_SERVICE_CREDENTIALS_MODULE = "src/lib/api-edge/service-credentials.ts";

export const SERVICE_AUTH_SYMBOLS = [
  "SERVICE_AUTH_HEADER",
  "SERVICE_CALLER_HEADER",
  "createServiceAuthHeaders",
  "createCoreServiceAuthHeaders",
  "requireServiceAuth",
  "authenticateServiceCaller",
  "hasValidServiceAuth",
  "createServiceAuthPolicy",
] as const;

const SERVICE_AUTH_SYMBOL_SET = new Set<string>(SERVICE_AUTH_SYMBOLS);

const SERVICE_CORE_DEFINED_SYMBOLS = new Set<string>([
  "SERVICE_AUTH_HEADER",
  "SERVICE_CALLER_HEADER",
  "createServiceAuthHeaders",
  "requireServiceAuth",
  "authenticateServiceCaller",
  "hasValidServiceAuth",
  "createServiceAuthPolicy",
]);

export interface AuthCensusHit {
  readonly file: string;
  readonly count: number;
}

export interface AuthCensusReportEntry {
  readonly file: string;
  readonly rule: "RPT_USERID_DELEGATION";
  readonly symbols: readonly string[];
  readonly userIdEvidence: readonly string[];
}

export interface AuthCensusJson {
  readonly version: 1;
  readonly rules: Readonly<Record<AuthCensusRuleId, readonly AuthCensusHit[]>>;
  readonly report: {
    readonly RPT_USERID_DELEGATION: readonly AuthCensusReportEntry[];
  };
  readonly summary: Readonly<Record<AuthCensusRuleId | "RPT_USERID_DELEGATION", number>>;
}

export interface AuthCensusBaselineEntry {
  readonly rule: AuthCensusRuleId;
  readonly file: string;
  readonly count: number;
  readonly reason: string;
  readonly m27Row: string;
  readonly class: AuthCensusBaselineClass;
}

export interface AuthCensusBaseline {
  readonly version: 1;
  readonly entries: readonly AuthCensusBaselineEntry[];
}

export interface FileAuthScanResult {
  readonly file: string;
  readonly counts: Record<AuthCensusRuleId, number>;
  readonly matchedSymbols: string[];
  readonly userIdEvidence: string[];
}

function getPropertyNameText(name: ts.PropertyName | ts.BindingName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
    return name.text;
  }
  return null;
}

function isZodObjectCall(call: ts.CallExpression): boolean {
  if (!ts.isPropertyAccessExpression(call.expression)) return false;
  if (call.expression.name.text !== "object") return false;
  const target = call.expression.expression;
  return ts.isIdentifier(target) && (target.text === "z" || target.text === "zod");
}

function isServiceRoleToken(text: string): boolean {
  return /(?:^|_)service_role(?:$|_)/i.test(text);
}

function isDefiningOccurrence(relPath: string, symbolName: string): boolean {
  if (relPath === SERVICE_AUTH_CORE_MODULE && SERVICE_CORE_DEFINED_SYMBOLS.has(symbolName)) {
    return true;
  }
  if (relPath === CORE_SERVICE_CREDENTIALS_MODULE && symbolName === "createCoreServiceAuthHeaders") {
    return true;
  }
  return false;
}

export function scanFileForAuthCensus(relPath: string, sourceText: string): FileAuthScanResult {
  const counts: Record<AuthCensusRuleId, number> = {
    LIT_SERVICE_AUTH: 0,
    LIT_SERVICE_ROLE: 0,
    LIT_USER_ID: 0,
    SYM_SERVICE_AUTH: 0,
  };
  const matchedSymbols = new Set<string>();
  const userIdEvidence = new Set<string>();

  const sourceFile = ts.createSourceFile(relPath, sourceText, ts.ScriptTarget.Latest, true);

  function visit(node: ts.Node): void {
    // String / no-substitution template literals (comments are never part of AST)
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const lower = node.text.toLowerCase();
      if (lower === "x-service-auth") {
        counts.LIT_SERVICE_AUTH += 1;
      } else if (lower === "x-user-id") {
        counts.LIT_USER_ID += 1;
      }
      if (isServiceRoleToken(node.text)) {
        counts.LIT_SERVICE_ROLE += 1;
      }
    } else if (ts.isIdentifier(node)) {
      if (isServiceRoleToken(node.text)) {
        counts.LIT_SERVICE_ROLE += 1;
      }
      if (SERVICE_AUTH_SYMBOL_SET.has(node.text) && !isDefiningOccurrence(relPath, node.text)) {
        counts.SYM_SERVICE_AUTH += 1;
        matchedSymbols.add(node.text);
      }
    }

    // Report-only userId request shape detection: interface/type property signatures
    if (ts.isPropertySignature(node)) {
      const propName = getPropertyNameText(node.name);
      if (propName === "userId") {
        userIdEvidence.add("type-member:userId");
      }
    }

    // Report-only userId request shape detection: z.object({ userId: ... })
    if (ts.isCallExpression(node) && isZodObjectCall(node) && node.arguments.length > 0) {
      const firstArg = node.arguments[0];
      if (ts.isObjectLiteralExpression(firstArg)) {
        for (const prop of firstArg.properties) {
          if (ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) {
            const propName = getPropertyNameText(prop.name);
            if (propName === "userId") {
              userIdEvidence.add("zod-object:userId");
            }
          }
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  return {
    file: relPath,
    counts,
    matchedSymbols: [...matchedSymbols].sort(),
    userIdEvidence: [...userIdEvidence].sort(),
  };
}

export function buildAuthCensusJson(scanResults: readonly FileAuthScanResult[]): AuthCensusJson {
  const sorted = [...scanResults].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));

  const rules: Record<AuthCensusRuleId, AuthCensusHit[]> = {
    LIT_SERVICE_AUTH: [],
    LIT_SERVICE_ROLE: [],
    LIT_USER_ID: [],
    SYM_SERVICE_AUTH: [],
  };
  const delegationReport: AuthCensusReportEntry[] = [];

  for (const res of sorted) {
    for (const rule of AUTH_CENSUS_RULES) {
      if (res.counts[rule] > 0) {
        rules[rule].push({ file: res.file, count: res.counts[rule] });
      }
    }
    if (res.counts.SYM_SERVICE_AUTH > 0 && res.userIdEvidence.length > 0) {
      delegationReport.push({
        file: res.file,
        rule: "RPT_USERID_DELEGATION",
        symbols: res.matchedSymbols,
        userIdEvidence: res.userIdEvidence,
      });
    }
  }

  return {
    version: 1,
    rules,
    report: {
      RPT_USERID_DELEGATION: delegationReport,
    },
    summary: {
      LIT_SERVICE_AUTH: rules.LIT_SERVICE_AUTH.length,
      LIT_SERVICE_ROLE: rules.LIT_SERVICE_ROLE.length,
      LIT_USER_ID: rules.LIT_USER_ID.length,
      SYM_SERVICE_AUTH: rules.SYM_SERVICE_AUTH.length,
      RPT_USERID_DELEGATION: delegationReport.length,
    },
  };
}

export interface AuthCensusRatchetViolation {
  readonly code: "NEW_AUTH_SURFACE" | "AUTH_SURFACE_GREW";
  readonly rule: AuthCensusRuleId;
  readonly file: string;
  readonly actualCount: number;
  readonly baselineCount: number;
  readonly message: string;
}

export interface AuthCensusComparisonResult {
  readonly ok: boolean;
  readonly violations: readonly AuthCensusRatchetViolation[];
  readonly shrinks: readonly string[];
}

export function validateAuthCensusBaseline(
  baseline: AuthCensusBaseline,
  validM27RowIds?: ReadonlySet<string>,
): string[] {
  const errors: string[] = [];
  const validRules = new Set<string>(AUTH_CENSUS_RULES);
  const validClasses = new Set<string>(AUTH_CENSUS_CLASSES);
  const seenKeys = new Set<string>();

  for (const entry of baseline.entries) {
    if (!validRules.has(entry.rule)) {
      errors.push(`Invalid rule '${entry.rule}' for file '${entry.file}'`);
    }
    const key = `${entry.rule}::${entry.file}`;
    if (seenKeys.has(key)) {
      errors.push(`Duplicate baseline entry for (${entry.rule}, ${entry.file})`);
    }
    seenKeys.add(key);

    if (!entry.file || entry.file.includes("\\")) {
      errors.push(`Invalid POSIX file path '${entry.file}'`);
    }
    if (!Number.isInteger(entry.count) || entry.count < 1) {
      errors.push(`Invalid count '${entry.count}' for (${entry.rule}, ${entry.file})`);
    }
    if (!entry.reason || !entry.reason.trim()) {
      errors.push(`Missing reason for (${entry.rule}, ${entry.file})`);
    }
    if (!entry.m27Row || !entry.m27Row.trim()) {
      errors.push(`Missing m27Row for (${entry.rule}, ${entry.file})`);
    } else if (validM27RowIds && !validM27RowIds.has(entry.m27Row)) {
      errors.push(`Unknown m27Row '${entry.m27Row}' for (${entry.rule}, ${entry.file})`);
    }
    if (!validClasses.has(entry.class)) {
      errors.push(`Invalid class '${entry.class}' for (${entry.rule}, ${entry.file})`);
    }
  }

  return errors;
}

export function compareAuthCensusAgainstBaseline(
  census: AuthCensusJson,
  baseline: AuthCensusBaseline,
): AuthCensusComparisonResult {
  const baselineMap = new Map<string, AuthCensusBaselineEntry>();
  for (const entry of baseline.entries) {
    baselineMap.set(`${entry.rule}::${entry.file}`, entry);
  }

  const currentMap = new Map<string, number>();
  const violations: AuthCensusRatchetViolation[] = [];

  for (const rule of AUTH_CENSUS_RULES) {
    for (const hit of census.rules[rule]) {
      const key = `${rule}::${hit.file}`;
      currentMap.set(key, hit.count);
      const base = baselineMap.get(key);
      if (!base) {
        violations.push({
          code: "NEW_AUTH_SURFACE",
          rule,
          file: hit.file,
          actualCount: hit.count,
          baselineCount: 0,
          message: `NEW_AUTH_SURFACE ${rule} ${hit.file}: count=${hit.count} (not in baseline)`,
        });
      } else if (hit.count > base.count) {
        violations.push({
          code: "AUTH_SURFACE_GREW",
          rule,
          file: hit.file,
          actualCount: hit.count,
          baselineCount: base.count,
          message: `AUTH_SURFACE_GREW ${rule} ${hit.file}: count=${hit.count} > baseline=${base.count}`,
        });
      }
    }
  }

  const shrinks: string[] = [];
  const sortedBaseline = [...baseline.entries].sort((a, b) =>
    a.rule !== b.rule ? (a.rule < b.rule ? -1 : 1) : a.file < b.file ? -1 : a.file > b.file ? 1 : 0,
  );
  for (const base of sortedBaseline) {
    const key = `${base.rule}::${base.file}`;
    const actualCount = currentMap.get(key) ?? 0;
    if (actualCount < base.count) {
      shrinks.push(`SHRINK ${base.rule} ${base.file}`);
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    shrinks,
  };
}
