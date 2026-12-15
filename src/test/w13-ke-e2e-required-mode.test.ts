/**
 * W13-RA (`WAVE13_EXECUTION_BRIEF.md` §4 W13-RA, W5-F24) — Unit tests for `w5KeShadowE2ePrecondition`.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveKeJavaRuntime } from "../../scripts/ke/run-parity";
import { w5KeShadowE2ePrecondition } from "./w5-ke-shadow-e2e/required-mode";

describe("W13-RA W5-F24: w5KeShadowE2ePrecondition", () => {
  it("1. required mode with a bogus classpath gives fail 'KE classpath missing'", () => {
    const bogusClasspath = path.join(os.tmpdir(), "w13-ra-nonexistent-ke-classpath.txt");
    expect(fs.existsSync(bogusClasspath)).toBe(false);

    const runtime = resolveKeJavaRuntime(bogusClasspath);
    const decision = w5KeShadowE2ePrecondition(runtime, true, {
      W5_KE_SHADOW_E2E_REQUIRED: "1",
    });

    expect(decision.kind).toBe("fail");
    if (decision.kind === "fail") {
      expect(decision.reason).toContain("KE classpath missing");
    }
  });

  it("2. required mode with no Docker gives fail", () => {
    const decision = w5KeShadowE2ePrecondition(
      { java: "java", classpath: "platform-knowledge-engine.jar" },
      false,
      { W5_KE_SHADOW_E2E_REQUIRED: "1" },
    );

    expect(decision.kind).toBe("fail");
    if (decision.kind === "fail") {
      expect(decision.reason).toContain("no Docker engine");
    }
  });

  it("3. unset mode with missing preconditions gives skip", () => {
    const bogusRuntime = resolveKeJavaRuntime(
      path.join(os.tmpdir(), "w13-ra-nonexistent-ke-classpath-unset.txt"),
    );

    const missingClasspathDecision = w5KeShadowE2ePrecondition(bogusRuntime, true, {});
    expect(missingClasspathDecision.kind).toBe("skip");
    if (missingClasspathDecision.kind === "skip") {
      expect(missingClasspathDecision.reason.length).toBeGreaterThan(0);
    }

    const noDockerDecision = w5KeShadowE2ePrecondition(
      { java: "java", classpath: "platform-knowledge-engine.jar" },
      false,
      {},
    );
    expect(noDockerDecision.kind).toBe("skip");
    if (noDockerDecision.kind === "skip") {
      expect(noDockerDecision.reason).toContain("no Docker engine");
    }

    const disabledDecision = w5KeShadowE2ePrecondition(
      { java: "java", classpath: "platform-knowledge-engine.jar" },
      false,
      { W5_KE_SHADOW_E2E_REQUIRED: "0" },
    );
    expect(disabledDecision.kind).toBe("skip");
  });

  it("4. all preconditions present gives run (both unset and required)", () => {
    const runtime = { java: "java", classpath: "platform-knowledge-engine.jar" };

    expect(w5KeShadowE2ePrecondition(runtime, true, {})).toEqual({ kind: "run" });
    expect(
      w5KeShadowE2ePrecondition(runtime, true, { W5_KE_SHADOW_E2E_REQUIRED: "1" }),
    ).toEqual({ kind: "run" });
  });
});
