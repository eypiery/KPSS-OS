import type { Page } from "@playwright/test";
import type { ResolvedLearnerRoute } from "./routes";
import { MAP_TILES_BLOCKED_NOTE, blockMapTilerRequests } from "./screenshot";

export interface RgbaColor {
  readonly r: number; // 0..255
  readonly g: number; // 0..255
  readonly b: number; // 0..255
  readonly a: number; // 0..1
}

export interface AncestorStyleSample {
  readonly tagName: string;
  readonly backgroundColor: string;
  readonly backgroundImage: string;
  readonly opacity: string;
  readonly backdropFilter: string;
  readonly mixBlendMode: string;
  readonly hasOverlappingMediaOrCanvas?: boolean;
}

export type BackgroundResolution =
  | { readonly status: "RESOLVED"; readonly color: RgbaColor }
  | { readonly status: "UNDETERMINED"; readonly reason: string };

export type ContrastStatus = "PASS" | "FAIL" | "UNDETERMINED";

export interface ContrastSampleInput {
  readonly selector: string;
  readonly textPreview: string;
  readonly foregroundColor: string;
  readonly fontSizePx: number;
  readonly fontWeight: string;
  readonly isUiControl?: boolean;
  readonly ancestors: readonly AncestorStyleSample[];
}

export interface ContrastEvaluationResult {
  readonly selector: string;
  readonly textPreview: string;
  readonly status: ContrastStatus;
  readonly ratio: number | null;
  readonly requiredRatio: number;
  readonly reason: string | null;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function linearToSrgbByte(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  const srgb =
    clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return clampByte(srgb * 255);
}

function oklchToRgba(L: number, C: number, hDeg: number, alpha: number): RgbaColor {
  const hRad = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return {
    r: linearToSrgbByte(rLin),
    g: linearToSrgbByte(gLin),
    b: linearToSrgbByte(bLin),
    a: clamp01(alpha),
  };
}

/** Parses CSS `rgb()`, `rgba()`, `#hex`, `transparent`, `color(srgb ...)`, and `oklch()`. */
export function parseCssColor(raw: string): RgbaColor | null {
  const text = raw.trim().toLowerCase();
  if (!text) return null;
  if (text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };

  if (text.startsWith("#")) {
    const hex = text.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = Number.parseInt(hex[0] + hex[0], 16);
      const g = Number.parseInt(hex[1] + hex[1], 16);
      const b = Number.parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? Number.parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if ([r, g, b, a].some(Number.isNaN)) return null;
      return { r, g, b, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b, a].some(Number.isNaN)) return null;
      return { r, g, b, a };
    }
    return null;
  }

  const rgbMatch = text.match(
    /^rgba?\(\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/,
  );
  if (rgbMatch) {
    const parseChannel = (token: string): number =>
      token.endsWith("%") ? (Number.parseFloat(token) / 100) * 255 : Number.parseFloat(token);
    const parseAlpha = (token: string | undefined): number => {
      if (!token) return 1;
      return token.endsWith("%") ? Number.parseFloat(token) / 100 : Number.parseFloat(token);
    };
    const r = parseChannel(rgbMatch[1]);
    const g = parseChannel(rgbMatch[2]);
    const b = parseChannel(rgbMatch[3]);
    const a = parseAlpha(rgbMatch[4]);
    if ([r, g, b, a].some(Number.isNaN)) return null;
    return { r: clampByte(r), g: clampByte(g), b: clampByte(b), a: clamp01(a) };
  }

  const srgbMatch = text.match(
    /^color\(\s*srgb\s+([0-9.e+-]+)\s+([0-9.e+-]+)\s+([0-9.e+-]+)(?:\s*\/\s*([0-9.]+%?))?\s*\)$/,
  );
  if (srgbMatch) {
    const r = Number.parseFloat(srgbMatch[1]) * 255;
    const g = Number.parseFloat(srgbMatch[2]) * 255;
    const b = Number.parseFloat(srgbMatch[3]) * 255;
    const alphaRaw = srgbMatch[4];
    const a = alphaRaw
      ? alphaRaw.endsWith("%")
        ? Number.parseFloat(alphaRaw) / 100
        : Number.parseFloat(alphaRaw)
      : 1;
    if ([r, g, b, a].some(Number.isNaN)) return null;
    return { r: clampByte(r), g: clampByte(g), b: clampByte(b), a: clamp01(a) };
  }

  const oklchMatch = text.match(
    /^oklch\(\s*([0-9.]+%?)\s+([0-9.]+)\s+([0-9.]+)(?:deg)?(?:\s*\/\s*([0-9.]+%?))?\s*\)$/,
  );
  if (oklchMatch) {
    const lRaw = oklchMatch[1];
    const L = lRaw.endsWith("%") ? Number.parseFloat(lRaw) / 100 : Number.parseFloat(lRaw);
    const C = Number.parseFloat(oklchMatch[2]);
    const H = Number.parseFloat(oklchMatch[3]);
    const alphaRaw = oklchMatch[4];
    const a = alphaRaw
      ? alphaRaw.endsWith("%")
        ? Number.parseFloat(alphaRaw) / 100
        : Number.parseFloat(alphaRaw)
      : 1;
    if ([L, C, H, a].some(Number.isNaN)) return null;
    return oklchToRgba(L, C, H, a);
  }

  return null;
}

/** Composites `fg` (potentially semi-transparent) over `bg` using Porter-Duff source-over. */
export function compositeOver(fg: RgbaColor, bg: RgbaColor): RgbaColor {
  if (fg.a >= 0.999) return { ...fg, a: 1 };
  const alpha = fg.a + bg.a * (1 - fg.a);
  if (alpha <= 0) return { r: 0, g: 0, b: 0, a: 0 };
  const r = (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / alpha;
  const g = (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / alpha;
  const b = (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / alpha;
  return { r: clampByte(r), g: clampByte(g), b: clampByte(b), a: clamp01(alpha) };
}

export function relativeLuminance(rgb: Pick<RgbaColor, "r" | "g" | "b">): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/** Computes WCAG contrast ratio, compositing foreground alpha < 1 over `bg` first. */
export function contrastRatio(fg: RgbaColor, bg: RgbaColor): number {
  const opaqueBg: RgbaColor = bg.a < 0.999 ? compositeOver(bg, { r: 255, g: 255, b: 255, a: 1 }) : bg;
  const compositedFg = fg.a < 0.999 ? compositeOver(fg, opaqueBg) : fg;
  const l1 = relativeLuminance(compositedFg);
  const l2 = relativeLuminance(opaqueBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isLargeText(fontSizePx: number, fontWeight: string | number): boolean {
  const numericWeight =
    typeof fontWeight === "number"
      ? fontWeight
      : fontWeight.trim().toLowerCase() === "bold"
        ? 700
        : Number.parseFloat(fontWeight) || 400;
  return fontSizePx >= 24 || (fontSizePx >= 18.66 && numericWeight >= 700);
}

const NON_SOLID_MEDIA_TAGS = new Set(["CANVAS", "IMG", "VIDEO", "PICTURE", "SVG"]);

/**
 * D-FP-9 ancestor walk for background color resolution.
 * Walks from the element itself up through ancestors until an opaque solid
 * `background-color` is reached. If a gradient, image, canvas, video, partial
 * opacity, backdrop-filter, or blend mode is encountered first, returns
 * `UNDETERMINED`.
 */
export function resolveBackgroundFromAncestors(
  ancestors: readonly AncestorStyleSample[],
): BackgroundResolution {
  const translucentOverlays: RgbaColor[] = [];

  for (const layer of ancestors) {
    const tag = layer.tagName.toUpperCase();
    if (NON_SOLID_MEDIA_TAGS.has(tag)) {
      return { status: "UNDETERMINED", reason: `media-or-canvas-ancestor:${tag.toLowerCase()}` };
    }
    if (layer.hasOverlappingMediaOrCanvas) {
      return { status: "UNDETERMINED", reason: "overlapping-media-or-canvas" };
    }

    const bgImage = layer.backgroundImage.trim().toLowerCase();
    if (bgImage && bgImage !== "none") {
      const reason = bgImage.includes("gradient(") ? "gradient" : "background-image";
      return { status: "UNDETERMINED", reason };
    }

    const opacity = Number.parseFloat(layer.opacity);
    if (!Number.isNaN(opacity) && opacity < 0.999) {
      return { status: "UNDETERMINED", reason: "partial-opacity" };
    }

    const backdrop = layer.backdropFilter.trim().toLowerCase();
    if (backdrop && backdrop !== "none") {
      return { status: "UNDETERMINED", reason: "backdrop-filter" };
    }

    const blend = layer.mixBlendMode.trim().toLowerCase();
    if (blend && blend !== "normal") {
      return { status: "UNDETERMINED", reason: "blend-mode" };
    }

    const parsedBg = parseCssColor(layer.backgroundColor);
    if (!parsedBg) {
      return { status: "UNDETERMINED", reason: `unparsed-background:${layer.backgroundColor}` };
    }

    if (parsedBg.a >= 0.999) {
      let resolved: RgbaColor = { ...parsedBg, a: 1 };
      for (let i = translucentOverlays.length - 1; i >= 0; i -= 1) {
        resolved = compositeOver(translucentOverlays[i]!, resolved);
      }
      return { status: "RESOLVED", color: resolved };
    }

    if (parsedBg.a > 0) {
      translucentOverlays.push(parsedBg);
    }
  }

  let canvasDefault: RgbaColor = { r: 255, g: 255, b: 255, a: 1 };
  for (let i = translucentOverlays.length - 1; i >= 0; i -= 1) {
    canvasDefault = compositeOver(translucentOverlays[i]!, canvasDefault);
  }
  return { status: "RESOLVED", color: canvasDefault };
}

/** Evaluates text contrast under D-FP-9 rules (>= 4.5 body, >= 3.0 large/UI). */
export function evaluateTextContrast(input: ContrastSampleInput): ContrastEvaluationResult {
  const requiredRatio =
    input.isUiControl || isLargeText(input.fontSizePx, input.fontWeight) ? 3.0 : 4.5;

  const fg = parseCssColor(input.foregroundColor);
  if (!fg) {
    return {
      selector: input.selector,
      textPreview: input.textPreview,
      status: "UNDETERMINED",
      ratio: null,
      requiredRatio,
      reason: `unparsed-foreground:${input.foregroundColor}`,
    };
  }

  const bgResolution = resolveBackgroundFromAncestors(input.ancestors);
  if (bgResolution.status === "UNDETERMINED") {
    return {
      selector: input.selector,
      textPreview: input.textPreview,
      status: "UNDETERMINED",
      ratio: null,
      requiredRatio,
      reason: bgResolution.reason,
    };
  }

  const ratio = Number(contrastRatio(fg, bgResolution.color).toFixed(2));
  return {
    selector: input.selector,
    textPreview: input.textPreview,
    status: ratio >= requiredRatio ? "PASS" : "FAIL",
    ratio,
    requiredRatio,
    reason: ratio >= requiredRatio ? null : `contrast ${ratio}:1 < ${requiredRatio}:1`,
  };
}

export interface A11yAuditResult {
  readonly routeId: string;
  readonly urlPath: string;
  readonly width: number;
  readonly mapTilesBlocked: boolean;
  readonly note: string | null;
  readonly headings: {
    readonly ok: boolean;
    readonly h1Count: number;
    readonly skippedLevels: readonly string[];
  };
  readonly accessibleNames: {
    readonly ok: boolean;
    readonly total: number;
    readonly missing: readonly string[];
  };
  readonly focus: {
    readonly ok: boolean;
    readonly tabStops: number;
    readonly invisibleRingCount: number;
    readonly invisibleRingElements: readonly string[];
    readonly primaryActionReached: boolean;
  };
  readonly touchTargets: {
    readonly ok: boolean;
    readonly checked: boolean;
    readonly total: number;
    readonly below24: readonly { selector: string; width: number; height: number }[];
    readonly below44Count: number;
    readonly inlineExemptCount: number;
  };
  readonly reducedMotion: {
    readonly ok: boolean;
    readonly violations: readonly { selector: string; animationName: string; durationMs: number }[];
  };
  readonly contrast: {
    readonly ok: boolean;
    readonly checkedCount: number;
    readonly passCount: number;
    readonly failCount: number;
    readonly undeterminedCount: number;
    readonly failures: readonly ContrastEvaluationResult[];
    readonly undetermined: readonly ContrastEvaluationResult[];
  };
  readonly passed: boolean;
}

export async function runInHouseA11yAudit(
  page: Page,
  options: {
    route: ResolvedLearnerRoute;
    width: number;
    whitelistedAnimations?: readonly string[];
  },
): Promise<A11yAuditResult> {
  await blockMapTilerRequests(page);

  const isMobile = options.width <= 430;
  const whitelist = options.whitelistedAnimations ?? [];

  // 1. Collect headings, accessible names, touch targets, and contrast samples
  const domSnapshot = await page.evaluate((collectMobileTargets: boolean) => {
    const normalizeColor = (raw: string): string => {
      if (!raw || raw === "transparent") return raw;
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext("2d");
      if (!ctx) return raw;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0)";
      ctx.fillStyle = raw;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      const a = Number((data[3] / 255).toFixed(4));
      return `rgba(${data[0]}, ${data[1]}, ${data[2]}, ${a})`;
    };

    const describeEl = (el: Element): string => {
      const id = el.id ? `#${el.id}` : "";
      const cls =
        typeof el.className === "string" && el.className.trim()
          ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}`
          : "";
      return `${el.tagName.toLowerCase()}${id}${cls}`;
    };

    const isVisible = (el: Element): boolean => {
      if (el.closest('[aria-hidden="true"]')) return false;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || Number.parseFloat(style.opacity) === 0) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };

    // Headings
    const headingEls = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')).filter(
      isVisible,
    );
    let h1Count = 0;
    let prevLevel = 0;
    const skippedLevels: string[] = [];
    for (const h of headingEls) {
      const tag = h.tagName.toUpperCase();
      const level = /^H[1-6]$/.test(tag)
        ? Number.parseInt(tag.slice(1), 10)
        : Number.parseInt(h.getAttribute("aria-level") ?? "2", 10);
      if (level === 1) h1Count += 1;
      if (prevLevel > 0 && level > prevLevel + 1) {
        skippedLevels.push(`${describeEl(h)} (h${prevLevel} -> h${level})`);
      }
      prevLevel = level;
    }

    // Accessible names on interactive controls
    const interactiveSelector = [
      "a[href]",
      "button",
      'input:not([type="hidden"])',
      "select",
      "textarea",
      '[role="button"]',
      '[role="link"]',
      '[role="checkbox"]',
      '[role="radio"]',
      '[role="switch"]',
      '[role="tab"]',
      '[role="menuitem"]',
      '[tabindex]:not([tabindex="-1"])',
    ].join(", ");

    const interactiveEls = Array.from(document.querySelectorAll(interactiveSelector)).filter((el) => {
      if (!isVisible(el)) return false;
      if ((el as HTMLButtonElement).disabled) return false;
      return true;
    });

    const getAccessibleName = (el: Element): string => {
      const ariaLabel = el.getAttribute("aria-label")?.trim();
      if (ariaLabel) return ariaLabel;
      const labelledBy = el.getAttribute("aria-labelledby")?.trim();
      if (labelledBy) {
        const parts = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
          .filter(Boolean);
        if (parts.length > 0) return parts.join(" ");
      }
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
        if (el.id) {
          const explicitLabel = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
          const labelText = explicitLabel?.textContent?.trim();
          if (labelText) return labelText;
        }
        const wrappingLabel = el.closest("label")?.textContent?.trim();
        if (wrappingLabel) return wrappingLabel;
        if (el instanceof HTMLInputElement && ["submit", "button", "reset"].includes(el.type) && el.value.trim()) {
          return el.value.trim();
        }
        if (el instanceof HTMLInputElement && el.type === "image" && el.alt.trim()) {
          return el.alt.trim();
        }
      }
      const title = el.getAttribute("title")?.trim();
      if (title) return title;
      const imgAlt = el.querySelector("img[alt]")?.getAttribute("alt")?.trim();
      if (imgAlt) return imgAlt;
      const text = el.textContent?.replace(/\s+/g, " ").trim() ?? "";
      return text;
    };

    const missingNames: string[] = [];
    const below24: Array<{ selector: string; width: number; height: number }> = [];
    let below44Count = 0;
    let inlineExemptCount = 0;

    // Capture unfocused focus-ring baseline for Tab traversal check
    let uidCounter = 0;
    for (const el of interactiveEls) {
      uidCounter += 1;
      el.setAttribute("data-final-a11y-uid", String(uidCounter));
      const baselineStyle = getComputedStyle(el);
      el.setAttribute(
        "data-final-unfocused-ring",
        `${baselineStyle.outlineStyle}|${baselineStyle.outlineWidth}|${baselineStyle.outlineColor}|${baselineStyle.boxShadow}`,
      );

      if (getAccessibleName(el).length === 0) {
        missingNames.push(describeEl(el));
      }

      if (collectMobileTargets) {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const isInlineTextLink =
          el.tagName.toUpperCase() === "A" &&
          style.display === "inline" &&
          Boolean(el.closest("p, li, blockquote, dd"));
        if (isInlineTextLink) {
          inlineExemptCount += 1;
        } else {
          if (rect.width < 44 || rect.height < 44) {
            below44Count += 1;
          }
          if (rect.width < 23.5 || rect.height < 23.5) {
            below24.push({
              selector: describeEl(el),
              width: Number(rect.width.toFixed(1)),
              height: Number(rect.height.toFixed(1)),
            });
          }
        }
      }
    }

    // Contrast samples: collect visible elements with direct text nodes
    const contrastSamples: Array<{
      selector: string;
      textPreview: string;
      foregroundColor: string;
      fontSizePx: number;
      fontWeight: string;
      isUiControl: boolean;
      ancestors: Array<{
        tagName: string;
        backgroundColor: string;
        backgroundImage: string;
        opacity: string;
        backdropFilter: string;
        mixBlendMode: string;
        hasOverlappingMediaOrCanvas: boolean;
      }>;
    }> = [];

    const textElements = Array.from(
      document.querySelectorAll("h1, h2, h3, h4, h5, h6, p, a, button, label, span, li, td, th, strong, em"),
    ).filter(isVisible);

    for (const el of textElements) {
      if (contrastSamples.length >= 120) break;
      const directText = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent?.trim() ?? "")
        .join(" ")
        .trim();
      if (!directText) continue;

      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const cx = Math.min(window.innerWidth - 1, Math.max(0, rect.left + rect.width / 2));
      const cy = Math.min(window.innerHeight - 1, Math.max(0, rect.top + rect.height / 2));
      const stack =
        cx >= 0 && cy >= 0 && cx < window.innerWidth && cy < window.innerHeight
          ? document.elementsFromPoint(cx, cy)
          : [];
      const selfIdx = stack.indexOf(el);
      const behindSelf = selfIdx >= 0 ? stack.slice(selfIdx + 1) : [];

      const ancestors: Array<{
        tagName: string;
        backgroundColor: string;
        backgroundImage: string;
        opacity: string;
        backdropFilter: string;
        mixBlendMode: string;
        hasOverlappingMediaOrCanvas: boolean;
      }> = [];

      let cur: Element | null = el;
      while (cur) {
        const cs = getComputedStyle(cur);
        const curBg = normalizeColor(cs.backgroundColor);
        const curHasOpaqueBg = curBg.endsWith(", 1)") && cs.backgroundImage === "none";
        const mediaBehindBeforeAncestor = behindSelf.some((bgEl) => {
          if (bgEl === cur || cur?.contains(bgEl)) {
            const tag = bgEl.tagName.toUpperCase();
            if (["CANVAS", "IMG", "VIDEO", "PICTURE"].includes(tag)) return true;
            const bgCs = getComputedStyle(bgEl);
            if (bgCs.backgroundImage && bgCs.backgroundImage !== "none") return true;
          }
          return false;
        });

        ancestors.push({
          tagName: cur.tagName,
          backgroundColor: curBg,
          backgroundImage: cs.backgroundImage,
          opacity: cs.opacity,
          backdropFilter: cs.backdropFilter || "none",
          mixBlendMode: cs.mixBlendMode || "normal",
          hasOverlappingMediaOrCanvas: mediaBehindBeforeAncestor,
        });
        if (curHasOpaqueBg && !mediaBehindBeforeAncestor) break;
        cur = cur.parentElement;
      }

      contrastSamples.push({
        selector: describeEl(el),
        textPreview: directText.slice(0, 60),
        foregroundColor: normalizeColor(style.color),
        fontSizePx: Number.parseFloat(style.fontSize) || 16,
        fontWeight: style.fontWeight,
        isUiControl: el.matches("button, a, label, [role='button']"),
        ancestors,
      });
    }

    return {
      h1Count,
      skippedLevels,
      interactiveCount: interactiveEls.length,
      missingNames,
      below24,
      below44Count,
      inlineExemptCount,
      contrastSamples,
    };
  }, isMobile);

  // 2. Tab traversal for visible focus ring + primary action reachability
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.scrollTo(0, 0);
  });

  const visitedFocusIds = new Set<string>();
  const invisibleRingElements: string[] = [];
  let primaryActionReached = false;
  const maxTabs = Math.min(Math.max(domSnapshot.interactiveCount + 4, 20), 65);

  for (let step = 0; step < maxTabs; step += 1) {
    await page.keyboard.press("Tab");
    const stepInfo = await page.evaluate(() => {
      const active = document.activeElement;
      if (!active || active === document.body || active === document.documentElement) {
        return { done: true as const };
      }
      const uid = active.getAttribute("data-final-a11y-uid") ?? active.tagName;
      const before = active.getAttribute("data-final-unfocused-ring") ?? "";
      const cs = getComputedStyle(active);
      const after = `${cs.outlineStyle}|${cs.outlineWidth}|${cs.outlineColor}|${cs.boxShadow}`;
      const hasVisibleOutline = cs.outlineStyle !== "none" && Number.parseFloat(cs.outlineWidth) > 0;
      const hasBoxShadow = cs.boxShadow !== "none";
      const ringChanged = before !== "" ? after !== before && (hasVisibleOutline || hasBoxShadow) : hasVisibleOutline || hasBoxShadow;
      const isPrimary =
        active.matches('[data-primary-action], button[type="submit"]') ||
        Boolean(active.closest("main") && active.matches("a[href], button:not([disabled])"));
      const label = `${active.tagName.toLowerCase()}${active.id ? `#${active.id}` : ""}`;
      return { done: false as const, uid, ringChanged, isPrimary, label };
    });

    if (stepInfo.done) break;
    if (visitedFocusIds.has(stepInfo.uid)) break;
    visitedFocusIds.add(stepInfo.uid);
    if (!stepInfo.ringChanged) {
      invisibleRingElements.push(stepInfo.label);
    }
    if (stepInfo.isPrimary) {
      primaryActionReached = true;
    }
  }

  // 3. Reduced-motion check under `prefers-reduced-motion: reduce`
  await page.emulateMedia({ reducedMotion: "reduce" });
  const motionViolations = await page.evaluate((allowed: readonly string[]) => {
    const allowedSet = new Set(allowed);
    const out: Array<{ selector: string; animationName: string; durationMs: number }> = [];

    const parseDurationMs = (raw: string): number => {
      let maxMs = 0;
      for (const part of raw.split(",")) {
        const trimmed = part.trim().toLowerCase();
        if (!trimmed) continue;
        if (trimmed.endsWith("ms")) {
          maxMs = Math.max(maxMs, Number.parseFloat(trimmed) || 0);
        } else if (trimmed.endsWith("s")) {
          maxMs = Math.max(maxMs, (Number.parseFloat(trimmed) || 0) * 1000);
        }
      }
      return maxMs;
    };

    const all = Array.from(document.querySelectorAll("*"));
    for (const el of all) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      if (cs.animationName && cs.animationName !== "none") {
        const names = cs.animationName.split(",").map((s) => s.trim());
        const durationMs = parseDurationMs(cs.animationDuration);
        if (durationMs > 10 && names.some((n) => !allowedSet.has(n))) {
          out.push({
            selector: `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}`,
            animationName: cs.animationName,
            durationMs,
          });
        }
      }
    }
    return out;
  }, whitelist);
  await page.emulateMedia({ reducedMotion: "no-preference" });

  // 4. Evaluate contrast in Node via exported pure evaluator
  const contrastResults = domSnapshot.contrastSamples.map(evaluateTextContrast);
  const failures = contrastResults.filter((r) => r.status === "FAIL");
  const undetermined = contrastResults.filter((r) => r.status === "UNDETERMINED");
  const passCount = contrastResults.filter((r) => r.status === "PASS").length;

  const headingsOk = domSnapshot.h1Count === 1 && domSnapshot.skippedLevels.length === 0;
  const namesOk = domSnapshot.missingNames.length === 0;
  const focusOk =
    domSnapshot.interactiveCount === 0 ||
    (visitedFocusIds.size > 0 && invisibleRingElements.length === 0 && primaryActionReached);
  const touchOk = !isMobile || domSnapshot.below24.length === 0;
  const motionOk = motionViolations.length === 0;
  const contrastOk = failures.length === 0;

  return {
    routeId: options.route.id,
    urlPath: options.route.urlPath,
    width: options.width,
    mapTilesBlocked: options.route.hasMap,
    note: options.route.hasMap ? MAP_TILES_BLOCKED_NOTE : null,
    headings: {
      ok: headingsOk,
      h1Count: domSnapshot.h1Count,
      skippedLevels: domSnapshot.skippedLevels,
    },
    accessibleNames: {
      ok: namesOk,
      total: domSnapshot.interactiveCount,
      missing: domSnapshot.missingNames,
    },
    focus: {
      ok: focusOk,
      tabStops: visitedFocusIds.size,
      invisibleRingCount: invisibleRingElements.length,
      invisibleRingElements,
      primaryActionReached,
    },
    touchTargets: {
      ok: touchOk,
      checked: isMobile,
      total: domSnapshot.interactiveCount,
      below24: domSnapshot.below24,
      below44Count: domSnapshot.below44Count,
      inlineExemptCount: domSnapshot.inlineExemptCount,
    },
    reducedMotion: {
      ok: motionOk,
      violations: motionViolations,
    },
    contrast: {
      ok: contrastOk,
      checkedCount: contrastResults.length,
      passCount,
      failCount: failures.length,
      undeterminedCount: undetermined.length,
      failures,
      undetermined,
    },
    passed: headingsOk && namesOk && focusOk && touchOk && motionOk && contrastOk,
  };
}
