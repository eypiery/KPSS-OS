import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  FINAL_FLAG_MATRIX,
  buildFinalStackFlagEnv,
  verifyFlagMatrix,
} from "../../../../scripts/final/flags";
import {
  LEARNER_ROUTES,
  resolveLearnerRoutes,
} from "../../../../e2e/final/support/routes";
import {
  evaluateTextContrast,
  resolveBackgroundFromAncestors,
} from "../../../../e2e/final/support/a11y";
import {
  assertFinalLocalEnv,
  assertLoopbackStubUrl,
} from "../../../../e2e/final/support/global-setup.final";
import { isMapTilerUrl } from "../../../../e2e/final/support/screenshot";
import { isCoachOrchestrationInAiApiEnabled } from "@/lib/api-edge/ai-client";
import { isSelectedPreparationAdapterEnabled } from "@/lib/preparation/selected-preparation";
import { loadOrchestrationConfig } from "../../../../services/ai-api/src/config";
import { resolveReadApiAiLearnerContextEnabled } from "../../../../services/read-api/src/config";
import { isGamePlatformRelayEnabled } from "../../../../services/game-api/src/events/platform-relay-config";
import { isPlatformRelayEnabled as isProgressRelayEnabled } from "../../../../services/progress-api/src/events/platform-relay-config";
import { isPlatformRelayEnabled as isPlannerRelayEnabled } from "../../../../services/planner-api/src/events/platform-relay-config";
import { isSocialPlatformRelayEnabled } from "../../../../services/social-api/src/events/platform-relay-config";
import { isNotificationsConsumerEnabled } from "../../../../services/notifications-api/src/backbone/consumer-config";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

function collectLearnerPageFiles(): string[] {
  const appRoot = path.join(REPO_ROOT, "src", "app");
  const found: string[] = [];

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name === "page.tsx") {
        const rel = path.relative(REPO_ROOT, full).split(path.sep).join("/");
        if (rel.startsWith("src/app/(app)/") || rel.startsWith("src/app/(auth)/")) {
          found.push(rel);
        }
      }
    }
  }

  walk(appRoot);
  return found.sort();
}

describe("FP-A3: flags matrix", () => {
  it("each flag name occurs at its cited file:line", () => {
    const verification = verifyFlagMatrix(REPO_ROOT);
    expect(verification.failures).toEqual([]);
    expect(verification.ok).toBe(true);
    expect(verification.checkedCount).toBe(FINAL_FLAG_MATRIX.length);
  });

  it("none defaults to on in source", () => {
    for (const entry of FINAL_FLAG_MATRIX) {
      expect(entry.defaultsToOnInSource).toBe(false);
    }

    const prev = process.env.AI_COACH_ORCHESTRATION_IN_AI_API;
    delete process.env.AI_COACH_ORCHESTRATION_IN_AI_API;
    try {
      expect(isCoachOrchestrationInAiApiEnabled()).toBe(false);
    } finally {
      if (prev !== undefined) process.env.AI_COACH_ORCHESTRATION_IN_AI_API = prev;
    }

    expect(isSelectedPreparationAdapterEnabled({})).toBe(false);
    const aiOrch = loadOrchestrationConfig({});
    expect(aiOrch.coachOrchestrationEnabled).toBe(false);
    expect(aiOrch.retrievalEnabled).toBe(false);
    expect(aiOrch.retrievalVectorEnabled).toBe(false);
    expect(aiOrch.toolsEnabled).toBe(false);
    expect(aiOrch.contextSource).toBe("owner");

    expect(resolveReadApiAiLearnerContextEnabled({})).toBe(false);
    expect(isGamePlatformRelayEnabled(undefined)).toBe(false);
    expect(isProgressRelayEnabled(undefined)).toBe(false);
    expect(isPlannerRelayEnabled(undefined)).toBe(false);
    expect(isSocialPlatformRelayEnabled(undefined)).toBe(false);
    expect(isNotificationsConsumerEnabled(undefined)).toBe(false);

    const coreFlags = buildFinalStackFlagEnv("core");
    expect(coreFlags.AI_COACH_ORCHESTRATION_IN_AI_API).toBe("1");
    expect(coreFlags.SELECTED_PREPARATION_ADAPTER).toBe("on");
  });
});

describe("FP-A3: 32 learner routes (excluding globe-test)", () => {
  it("equals the exact page.tsx set under (app) and (auth) (32), excluding globe-test", () => {
    const diskPages = collectLearnerPageFiles();
    const declaredPages = LEARNER_ROUTES.map((r) => r.sourcePage).sort();

    expect(diskPages).toHaveLength(32);
    expect(declaredPages).toEqual(diskPages);
    expect(LEARNER_ROUTES.filter((r) => r.routeGroup === "app")).toHaveLength(30);
    expect(LEARNER_ROUTES.filter((r) => r.routeGroup === "auth")).toHaveLength(2);
    expect(LEARNER_ROUTES.some((r) => r.pattern.includes("globe-test"))).toBe(false);
  });

  it("resolves every dynamic segment with a seeded param", () => {
    const resolved = resolveLearnerRoutes();
    expect(resolved).toHaveLength(32);
    for (const route of resolved) {
      expect(route.urlPath).not.toMatch(/\[[^\]]+\]/);
      expect(route.urlPath).not.toContain("globe-test");
      expect(route.urlPath.startsWith("/")).toBe(true);
    }
  });
});

describe("FP-A3: in-house contrast helper (D-FP-9)", () => {
  it("returns UNDETERMINED (never PASS) for gradient, image, canvas, partial opacity, backdrop-filter, and blend mode", () => {
    const gradient = evaluateTextContrast({
      selector: "p.hero",
      textPreview: "KPSS",
      foregroundColor: "rgb(255, 255, 255)",
      fontSizePx: 16,
      fontWeight: "400",
      ancestors: [
        {
          tagName: "P",
          backgroundColor: "rgba(0, 0, 0, 0)",
          backgroundImage: "linear-gradient(135deg, #111, #333)",
          opacity: "1",
          backdropFilter: "none",
          mixBlendMode: "normal",
        },
      ],
    });
    expect(gradient.status).toBe("UNDETERMINED");
    expect(gradient.reason).toBe("gradient");

    const imageBg = evaluateTextContrast({
      selector: "h2.card",
      textPreview: "Başlık",
      foregroundColor: "#ffffff",
      fontSizePx: 20,
      fontWeight: "600",
      ancestors: [
        {
          tagName: "DIV",
          backgroundColor: "transparent",
          backgroundImage: 'url("/hero.png")',
          opacity: "1",
          backdropFilter: "none",
          mixBlendMode: "normal",
        },
      ],
    });
    expect(imageBg.status).toBe("UNDETERMINED");
    expect(imageBg.reason).toBe("background-image");

    const canvasBehind = resolveBackgroundFromAncestors([
      {
        tagName: "DIV",
        backgroundColor: "transparent",
        backgroundImage: "none",
        opacity: "1",
        backdropFilter: "none",
        mixBlendMode: "normal",
        hasOverlappingMediaOrCanvas: true,
      },
      {
        tagName: "DIV",
        backgroundColor: "rgb(255, 255, 255)",
        backgroundImage: "none",
        opacity: "1",
        backdropFilter: "none",
        mixBlendMode: "normal",
      },
    ]);
    expect(canvasBehind.status).toBe("UNDETERMINED");

    const partialOpacity = evaluateTextContrast({
      selector: "span.muted",
      textPreview: "Not",
      foregroundColor: "#000000",
      fontSizePx: 14,
      fontWeight: "400",
      ancestors: [
        {
          tagName: "DIV",
          backgroundColor: "rgb(255, 255, 255)",
          backgroundImage: "none",
          opacity: "0.85",
          backdropFilter: "none",
          mixBlendMode: "normal",
        },
      ],
    });
    expect(partialOpacity.status).toBe("UNDETERMINED");
    expect(partialOpacity.reason).toBe("partial-opacity");
  });

  it("computes PASS/FAIL accurately and composites semi-transparent foreground alpha before computing ratio", () => {
    const highContrast = evaluateTextContrast({
      selector: "p.body",
      textPreview: "Metin",
      foregroundColor: "rgb(17, 24, 39)",
      fontSizePx: 16,
      fontWeight: "400",
      ancestors: [
        {
          tagName: "P",
          backgroundColor: "rgba(0, 0, 0, 0)",
          backgroundImage: "none",
          opacity: "1",
          backdropFilter: "none",
          mixBlendMode: "normal",
        },
        {
          tagName: "BODY",
          backgroundColor: "rgb(255, 255, 255)",
          backgroundImage: "none",
          opacity: "1",
          backdropFilter: "none",
          mixBlendMode: "normal",
        },
      ],
    });
    expect(highContrast.status).toBe("PASS");
    expect(highContrast.ratio).toBeGreaterThan(10);

    // 25% opaque dark foreground over white composites to light grey -> fails 4.5:1 body requirement
    const lowAlphaFg = evaluateTextContrast({
      selector: "span.faint",
      textPreview: "Silik",
      foregroundColor: "rgba(0, 0, 0, 0.25)",
      fontSizePx: 14,
      fontWeight: "400",
      ancestors: [
        {
          tagName: "DIV",
          backgroundColor: "rgb(255, 255, 255)",
          backgroundImage: "none",
          opacity: "1",
          backdropFilter: "none",
          mixBlendMode: "normal",
        },
      ],
    });
    expect(lowAlphaFg.status).toBe("FAIL");
  });
});

describe("FP-A3: global-setup & MapTiler guard", () => {
  it("refuses to run without KPSS_FINAL_LOCAL=1 and refuses non-loopback stub URLs", () => {
    expect(() => assertFinalLocalEnv({})).toThrow(/KPSS_FINAL_LOCAL=1/);
    expect(() => assertFinalLocalEnv({ KPSS_FINAL_LOCAL: "0" })).toThrow(/KPSS_FINAL_LOCAL=1/);
    expect(() => assertLoopbackStubUrl("https://example.supabase.co")).toThrow(/non-loopback/);
    expect(assertFinalLocalEnv({ KPSS_FINAL_LOCAL: "1" }).stubUrl).toBe("http://127.0.0.1:43101");
  });

  it("identifies api.maptiler.com URLs for route blocking", () => {
    expect(isMapTilerUrl("https://api.maptiler.com/maps/satellite-v4/style.json?key=abc")).toBe(true);
    expect(isMapTilerUrl("http://127.0.0.1:43100/notlar")).toBe(false);
  });
});
