import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const LAYOUT_PATH = path.join(REPO_ROOT, "src/app/layout.tsx");
const GLOBALS_CSS_PATH = path.join(REPO_ROOT, "src/app/globals.css");

const TURKISH_SPECIAL_CHARS = "ı İ ğ Ğ ş Ş ç Ç ö Ö ü Ü";

describe("FP-D0: Turkish Glyph & Typography Coverage (D-FP-6)", () => {
  const layoutSource = fs.readFileSync(LAYOUT_PATH, "utf8");
  const globalsCss = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");

  it("imports fonts solely via next/font/google with latin-ext subset for full Turkish character coverage", () => {
    expect(layoutSource).toContain('from "next/font/google"');
    expect(layoutSource).toContain("Geist");
    expect(layoutSource).toContain("Geist_Mono");
    expect(layoutSource).toContain("Plus_Jakarta_Sans");

    const fontConfigs = [...layoutSource.matchAll(/const\s+\w+\s*=\s*(Geist|Geist_Mono|Plus_Jakarta_Sans)\(\{([\s\S]*?)\}\);/g)];
    expect(fontConfigs.length).toBe(3);

    for (const [, fontName, body] of fontConfigs) {
      expect(body, `${fontName} subsets must include "latin"`).toMatch(/subsets:\s*\[[^\]]*"latin"[^\]]*\]/);
      expect(body, `${fontName} subsets must include "latin-ext" for (${TURKISH_SPECIAL_CHARS})`).toMatch(
        /subsets:\s*\[[^\]]*"latin-ext"[^\]]*\]/,
      );
      expect(body, `${fontName} should expose a CSS variable`).toMatch(/variable:\s*"--font-[a-z-]+"/);
    }
  });

  it("wires font CSS variables and tabular numerals in globals.css", () => {
    expect(globalsCss).toMatch(/--font-sans:\s*var\(--font-geist-sans\)/);
    expect(globalsCss).toMatch(/--font-mono:\s*var\(--font-geist-mono\)/);
    expect(globalsCss).toMatch(/--font-heading:\s*var\(--font-display\)/);
    expect(globalsCss).toContain("font-variant-numeric: tabular-nums");
  });
});
