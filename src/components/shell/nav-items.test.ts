import { describe, expect, it } from "vitest";
import {
  getMobilePrimaryItems,
  getOverflowNavigationItems,
  getRenderableNavigationGroups,
  PRODUCT_MODULES,
} from "./nav-items";

describe("platform navigation config", () => {
  it("renders only active platform destinations and keeps future modules as metadata", () => {
    expect(PRODUCT_MODULES.community.status).toBe("active");
    // GAME-FOUNDATION-A: `play` artık gerçek bir hedef (Oyun Merkezi + Hızlı
    // Tur). `identity` hâlâ yalnızca metadata — kendi grubu yok.
    expect(PRODUCT_MODULES.play.status).toBe("active");
    expect(PRODUCT_MODULES.identity.status).toBe("future");

    const renderedItems = getRenderableNavigationGroups().flatMap((group) => group.items);

    expect(renderedItems.some((item) => item.href === "/sosyal")).toBe(true);
    expect(renderedItems.some((item) => item.href === "/koc")).toBe(true);
    expect(renderedItems.some((item) => item.href === "/oyun")).toBe(true);
    expect(renderedItems.some((item) => item.module === "identity")).toBe(false);
  });

  it("keeps the game hub out of the mobile primary bar but reachable from overflow", () => {
    expect(getMobilePrimaryItems().some((item) => item.href === "/oyun")).toBe(false);
    expect(getOverflowNavigationItems().some((item) => item.href === "/oyun")).toBe(true);
  });

  it("limits mobile primary navigation to scalable platform destinations", () => {
    expect(getMobilePrimaryItems()).toHaveLength(4);
    expect(getMobilePrimaryItems().map((item) => item.href)).toEqual(["/", "/gunluk", "/notlar", "/tekrarlar"]);
  });
});
