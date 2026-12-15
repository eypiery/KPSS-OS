import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const GLOBALS_CSS_PATH = path.join(REPO_ROOT, "src/app/globals.css");
const DOCS_DESIGN_PATH = path.join(REPO_ROOT, "docs/design/DESIGN.md");
const DOCS_TOKENS_PATH = path.join(REPO_ROOT, "docs/design/tokens.md");
const LAYOUT_PATH = path.join(REPO_ROOT, "src/app/layout.tsx");

function extractTopLevelBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = [...css.matchAll(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`, "g"))];
  if (matches.length === 0) {
    throw new Error(`Could not find top-level CSS block for "${selector}"`);
  }
  return matches.map((m) => m[1]!).join("\n");
}

function extractReducedMotionBlock(css: string): string {
  const startIdx = css.indexOf("@media (prefers-reduced-motion: reduce)");
  if (startIdx === -1) {
    throw new Error("Missing @media (prefers-reduced-motion: reduce) block in globals.css");
  }
  const openBrace = css.indexOf("{", startIdx);
  let depth = 0;
  for (let i = openBrace; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        return css.slice(openBrace + 1, i);
      }
    }
  }
  throw new Error("Unclosed @media (prefers-reduced-motion: reduce) block");
}

function parseCssVars(block: string): Record<string, string> {
  const vars: Record<string, string> = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  for (const m of block.matchAll(re)) {
    vars[m[1]!] = m[2]!.trim();
  }
  return vars;
}

function resolveVar(name: string, vars: Record<string, string>, seen = new Set<string>()): string {
  const raw = vars[name];
  if (!raw) throw new Error(`Missing CSS token ${name}`);
  const varRef = raw.match(/^var\((--[a-z0-9-]+)\)$/i);
  if (!varRef) return raw;
  const target = varRef[1]!;
  if (seen.has(target)) throw new Error(`Circular CSS var reference: ${target}`);
  seen.add(target);
  return resolveVar(target, vars, seen);
}

function parseHexRgb(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(cleaned)) {
    throw new Error(`Expected 6-digit hex color, got "${hex}"`);
  }
  const n = Number.parseInt(cleaned, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  const linearize = (channel: number) => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function parseDurationSeconds(raw: string): number {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.endsWith("ms")) return Number.parseFloat(trimmed) / 1000;
  if (trimmed.endsWith("s")) return Number.parseFloat(trimmed);
  throw new Error(`Unexpected CSS duration format: "${raw}"`);
}

function extractDocumentedTokens(markdown: string): string[] {
  const matches = markdown.match(/`(--[a-z0-9-]+)`/g) ?? [];
  return [...new Set(matches.map((m) => m.slice(1, -1)))];
}

const REQUIRED_LIGHT_AND_DARK_TOKENS = [
  "--background",
  "--foreground",
  "--app-canvas",
  "--app-surface",
  "--app-surface-strong",
  "--app-surface-subtle",
  "--app-surface-selected",
  "--app-hover",
  "--app-line",
  "--app-soft-line",
  "--app-ink-soft",
  "--card",
  "--card-foreground",
  "--popover",
  "--popover-foreground",
  "--sidebar",
  "--sidebar-foreground",
  "--muted",
  "--muted-foreground",
  "--secondary",
  "--secondary-foreground",
  "--accent",
  "--accent-foreground",
  "--primary",
  "--primary-foreground",
  "--destructive",
  "--destructive-foreground",
  "--success",
  "--warning",
  "--danger",
  "--info",
  "--border",
  "--input",
  "--ring",
  "--chart-1",
  "--chart-2",
  "--chart-3",
  "--chart-4",
  "--chart-5",
  "--spectrum-amber",
  "--spectrum-cyan",
  "--spectrum-indigo",
  "--spectrum-coral",
  "--spectrum-emerald",
  "--spectrum-blue",
  "--spectrum-community",
  "--spectrum-play",
  "--spectrum-home",
] as const;

describe("FP-D0: Design Tokens Contract", () => {
  const globalsCss = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");
  const docsDesignMd = fs.readFileSync(DOCS_DESIGN_PATH, "utf8");
  const docsTokensMd = fs.readFileSync(DOCS_TOKENS_PATH, "utf8");
  const layoutTsx = fs.readFileSync(LAYOUT_PATH, "utf8");

  const lightVars = parseCssVars(extractTopLevelBlock(globalsCss, ":root"));
  const darkVars = parseCssVars(extractTopLevelBlock(globalsCss, ".dark"));

  it("defines every documented DESIGN.md and tokens.md color token in both light (:root) and dark (.dark)", () => {
    const sharedNonThemedTokens = new Set([
      "--radius",
      "--ease-premium",
      "--focus-ring",
      "--app-accent",
      "--app-accent-warm",
      "--app-shadow",
      "--app-shadow-deep",
    ]);

    const documented = [
      ...extractDocumentedTokens(docsDesignMd),
      ...extractDocumentedTokens(docsTokensMd),
    ].filter(
      (name) =>
        !name.startsWith("--font-") &&
        !name.startsWith("--radius-") &&
        !name.startsWith("--motion-") &&
        !name.startsWith("--z-") &&
        !name.startsWith("--notes-") &&
        !sharedNonThemedTokens.has(name),
    );

    for (const token of new Set([...REQUIRED_LIGHT_AND_DARK_TOKENS, ...documented])) {
      expect(lightVars[token], `light ${token}`).toBeDefined();
      expect(darkVars[token], `dark ${token}`).toBeDefined();
    }

    for (const sharedToken of sharedNonThemedTokens) {
      expect(lightVars[sharedToken], `root shared ${sharedToken}`).toBeDefined();
    }

    const documentedZTokens = [
      ...extractDocumentedTokens(docsDesignMd),
      ...extractDocumentedTokens(docsTokensMd),
    ].filter((name) => name.startsWith("--z-"));
    for (const zToken of new Set(documentedZTokens)) {
      expect(lightVars[zToken], `root z-index ${zToken}`).toBeDefined();
    }
  });

  it("meets WCAG 2.1 contrast (>= 4.5:1 text, >= 3.0:1 UI borders) for every declared light & dark pair", () => {
    const textPairs: readonly [fg: string, bg: string][] = [
      ["--foreground", "--background"],
      ["--foreground", "--app-canvas"],
      ["--card-foreground", "--card"],
      ["--popover-foreground", "--popover"],
      ["--sidebar-foreground", "--sidebar"],
      ["--muted-foreground", "--background"],
      ["--muted-foreground", "--card"],
      ["--muted-foreground", "--sidebar"],
      ["--primary-foreground", "--primary"],
      ["--primary", "--background"],
      ["--primary", "--card"],
      ["--destructive", "--background"],
      ["--destructive", "--card"],
      ["--success", "--card"],
      ["--warning", "--card"],
      ["--danger", "--card"],
      ["--info", "--card"],
      ["--spectrum-amber", "--app-canvas"],
      ["--spectrum-cyan", "--app-canvas"],
      ["--spectrum-indigo", "--app-canvas"],
      ["--spectrum-coral", "--app-canvas"],
      ["--spectrum-emerald", "--app-canvas"],
      ["--spectrum-blue", "--app-canvas"],
      ["--spectrum-community", "--app-canvas"],
      ["--spectrum-play", "--app-canvas"],
      ["--spectrum-home", "--app-canvas"],
    ];

    const uiPairs: readonly [ui: string, bg: string][] = [
      ["--input", "--background"],
      ["--input", "--card"],
      ["--ring", "--background"],
      ["--ring", "--card"],
    ];

    for (const [modeName, vars] of [
      ["light", lightVars],
      ["dark", darkVars],
    ] as const) {
      for (const [fgToken, bgToken] of textPairs) {
        const fgHex = resolveVar(fgToken, vars);
        const bgHex = resolveVar(bgToken, vars);
        const ratio = contrastRatio(fgHex, bgHex);
        expect(ratio, `${modeName} ${fgToken} (${fgHex}) on ${bgToken} (${bgHex})`).toBeGreaterThanOrEqual(4.5);
      }

      for (const [uiToken, bgToken] of uiPairs) {
        const uiHex = resolveVar(uiToken, vars);
        const bgHex = resolveVar(bgToken, vars);
        const ratio = contrastRatio(uiHex, bgHex);
        expect(ratio, `${modeName} ${uiToken} (${uiHex}) on ${bgToken} (${bgHex})`).toBeGreaterThanOrEqual(3.0);
      }
    }
  });

  it("collapses motion-token durations to <= 0.01s under prefers-reduced-motion: reduce", () => {
    const reducedBlock = extractReducedMotionBlock(globalsCss);
    const reducedVars = parseCssVars(reducedBlock);

    for (const token of ["--motion-duration-fast", "--motion-duration-base", "--motion-duration-slow"] as const) {
      expect(lightVars[token], `base ${token}`).toBeDefined();
      expect(reducedVars[token], `reduced ${token}`).toBeDefined();
      expect(parseDurationSeconds(reducedVars[token]!)).toBeLessThanOrEqual(0.01);
    }

    expect(reducedBlock).toMatch(/animation-duration:\s*0\.01ms\s*!important/);
    expect(reducedBlock).toMatch(/transition-duration:\s*0\.01ms\s*!important/);
  });

  it("preserves lang=\"tr\" on the root html element", () => {
    expect(layoutTsx).toMatch(/<html\s+lang="tr"/);
  });
});
