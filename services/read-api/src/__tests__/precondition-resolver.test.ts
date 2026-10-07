/** W4-J — PreconditionResolver over fake owner clients: outcome mapping, ordering and never-throw behaviour. */

import { describe, expect, it, vi } from "vitest";

import { createPreconditionResolver } from "../bootstrap/precondition-resolver.js";
import type { AccountEligibilityPort, BaselinePreparationPort } from "../bootstrap/precondition-resolver.js";

type EligibilityAnswer = Awaited<ReturnType<AccountEligibilityPort["check"]>>;
type BaselineAnswer = Awaited<ReturnType<BaselinePreparationPort["resolve"]>>;

const USER = "00000000-0000-4000-8000-0000000e0001";
const PREP = "00000000-0000-4000-8000-0000000e0002";

function setup(eligibility: EligibilityAnswer | Error, baseline: BaselineAnswer | Error) {
  const check = vi.fn(async () => {
    if (eligibility instanceof Error) throw eligibility;
    return eligibility;
  });
  const resolve = vi.fn(async () => {
    if (baseline instanceof Error) throw baseline;
    return baseline;
  });
  const resolver = createPreconditionResolver({
    eligibility: { check },
    baseline: { resolve },
  });
  return { resolver, check, resolve };
}

const ELIGIBLE: EligibilityAnswer = { outcome: "ELIGIBLE" };
const SUCCESS: BaselineAnswer = { outcome: "SUCCESS", preparationId: PREP };

describe("PreconditionResolver", () => {
  it("returns ready with the baseline preparation id for an eligible learner", async () => {
    const { resolver, check, resolve } = setup(ELIGIBLE, SUCCESS);
    expect(await resolver.resolve(USER)).toEqual({ status: "ready", userId: USER, preparationId: PREP });
    expect(check).toHaveBeenCalledWith(USER, undefined);
    expect(resolve).toHaveBeenCalledWith(USER, undefined);
  });

  it.each([
    ["NOT_ELIGIBLE", "not_eligible"],
    ["NOT_ESTABLISHED", "not_established"],
  ] as const)("returns ineligible (%s) and never asks for the baseline", async (outcome, reason) => {
    const { resolver, resolve } = setup({ outcome }, SUCCESS);
    expect(await resolver.resolve(USER)).toEqual({ status: "ineligible", userId: USER, reason });
    expect(resolve).not.toHaveBeenCalled();
  });

  it("returns no_baseline when the Preparation owner proves there is none", async () => {
    const { resolver } = setup(ELIGIBLE, { outcome: "NO_BASELINE" });
    expect(await resolver.resolve(USER)).toEqual({ status: "no_baseline", userId: USER });
  });

  it.each<[string, EligibilityAnswer]>([
    ["UNAVAILABLE", { outcome: "UNAVAILABLE" }],
    ["AUTH_CONFIG_FAILURE", { outcome: "AUTH_CONFIG_FAILURE" }],
    ["INVALID_RESPONSE", { outcome: "INVALID_RESPONSE" }],
  ])("maps eligibility %s to a failed outcome, never to eligible", async (label, eligibility) => {
    const { resolver, resolve } = setup(eligibility, SUCCESS);
    const r = await resolver.resolve(USER);
    expect(r).toMatchObject({ status: "failed", userId: USER, code: "ELIGIBILITY_UNAVAILABLE" });
    expect(JSON.stringify(r)).toContain(label);
    expect(resolve).not.toHaveBeenCalled();
  });

  it.each<[string, BaselineAnswer]>([
    ["INTEGRITY_VIOLATION", { outcome: "INTEGRITY_VIOLATION" }],
    ["UNAVAILABLE", { outcome: "UNAVAILABLE" }],
    ["AUTH_CONFIG_FAILURE", { outcome: "AUTH_CONFIG_FAILURE" }],
    ["INVALID_RESPONSE", { outcome: "INVALID_RESPONSE" }],
  ])("maps baseline %s to a failed outcome, never to no_baseline", async (label, baseline) => {
    const { resolver } = setup(ELIGIBLE, baseline);
    const r = await resolver.resolve(USER);
    expect(r).toMatchObject({ status: "failed", userId: USER, code: "BASELINE_UNAVAILABLE" });
    expect(JSON.stringify(r)).toContain(label);
  });

  it("converts a throwing eligibility client into a failed outcome without leaking its message", async () => {
    const { resolver, resolve } = setup(new TypeError(`boom ${USER}`), SUCCESS);
    const r = await resolver.resolve(USER);
    expect(r).toMatchObject({ status: "failed", code: "ELIGIBILITY_UNAVAILABLE", message: "eligibility query threw TypeError" });
    expect(resolve).not.toHaveBeenCalled();
  });

  it("converts a throwing baseline client into a failed outcome", async () => {
    const { resolver } = setup(ELIGIBLE, new Error("socket closed"));
    expect(await resolver.resolve(USER)).toMatchObject({ status: "failed", code: "BASELINE_UNAVAILABLE", message: "baseline query threw Error" });
  });

  it("forwards the trace context to both owners", async () => {
    const trace = { requestId: "r-1" };
    const { resolver, check, resolve } = setup(ELIGIBLE, SUCCESS);
    await resolver.resolve(USER, trace);
    expect(check).toHaveBeenCalledWith(USER, trace);
    expect(resolve).toHaveBeenCalledWith(USER, trace);
  });

  it("converts a non-Error throw from eligibility or baseline into a failed outcome", async () => {
    const checkThrowsNonError = vi.fn(async () => {
      throw "string rejection";
    });
    const resolveThrowsNonError = vi.fn(async () => {
      throw 503;
    });

    const resolverEligibility = createPreconditionResolver({
      eligibility: { check: checkThrowsNonError },
      baseline: { resolve: vi.fn(async () => SUCCESS) },
    });
    expect(await resolverEligibility.resolve(USER)).toEqual({
      status: "failed",
      userId: USER,
      code: "ELIGIBILITY_UNAVAILABLE",
      message: "eligibility query threw NonError",
    });

    const resolverBaseline = createPreconditionResolver({
      eligibility: { check: vi.fn(async () => ELIGIBLE) },
      baseline: { resolve: resolveThrowsNonError },
    });
    expect(await resolverBaseline.resolve(USER)).toEqual({
      status: "failed",
      userId: USER,
      code: "BASELINE_UNAVAILABLE",
      message: "baseline query threw NonError",
    });
  });

  it("maps unexpected outcome variants to failed without throwing", async () => {
    const { resolver: resolverEligibility, resolve } = setup({ outcome: "UNEXPECTED_STATUS" } as unknown as EligibilityAnswer, SUCCESS);
    const rEligibility = await resolverEligibility.resolve(USER);
    expect(rEligibility).toEqual({
      status: "failed",
      userId: USER,
      code: "ELIGIBILITY_UNAVAILABLE",
      message: "eligibility query UNEXPECTED_STATUS",
    });
    expect(resolve).not.toHaveBeenCalled();

    const { resolver: resolverBaseline } = setup(ELIGIBLE, { outcome: "UNKNOWN_OUTCOME" } as unknown as BaselineAnswer);
    const rBaseline = await resolverBaseline.resolve(USER);
    expect(rBaseline).toEqual({
      status: "failed",
      userId: USER,
      code: "BASELINE_UNAVAILABLE",
      message: "baseline query UNKNOWN_OUTCOME",
    });
  });
});
