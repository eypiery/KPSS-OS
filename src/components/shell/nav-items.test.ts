import { describe, expect, it } from "vitest";
import { getMobilePrimaryItems, getRenderableNavigationGroups, PRODUCT_MODULES } from "./nav-items";

describe("platform navigation config", () => {
  it("renders only active platform destinations and keeps future modules as metadata", () => {
    expect(PRODUCT_MODULES.community.status).toBe("active");
    expect(PRODUCT_MODULES.play.status).toBe("future");

    const renderedItems = getRenderableNavigationGroups().flatMap((group) => group.items);

    expect(renderedItems.some((item) => item.href === "/sosyal")).toBe(true);
    expect(renderedItems.some((item) => item.href === "/koc")).toBe(true);
    expect(renderedItems.some((item) => item.module === "play")).toBe(false);
  });

  it("limits mobile primary navigation to scalable platform destinations", () => {
    expect(getMobilePrimaryItems()).toHaveLength(4);
    expect(getMobilePrimaryItems().map((item) => item.href)).toEqual(["/", "/gunluk", "/notlar", "/tekrarlar"]);
  });
});
