import { describe, expect, it } from "vitest";

export const TEST_LEAK = "x-service-auth";

describe("w13 auth-census exclusions fixture", () => {
  it("retains fixture leak constant", () => {
    expect(TEST_LEAK).toBe("x-service-auth");
  });
});
