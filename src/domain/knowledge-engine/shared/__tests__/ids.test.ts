import { describe, expect, it } from "vitest";
import { BlockId, ConceptId, FactNodeId } from "../ids";
import { InvalidIdError } from "../errors";

describe("branded id kurucuları", () => {
  it("geçerli bir string değeri değiştirmeden brand'ler", () => {
    expect(FactNodeId("fn-1")).toBe("fn-1");
    expect(ConceptId("concept-1")).toBe("concept-1");
    expect(BlockId("block-1")).toBe("block-1");
  });

  it("boş string için InvalidIdError fırlatır", () => {
    expect(() => FactNodeId("")).toThrow(InvalidIdError);
  });

  it("yalnızca boşluk içeren string için InvalidIdError fırlatır", () => {
    expect(() => ConceptId("   ")).toThrow(InvalidIdError);
  });

  it("farklı brand'ler için hata mesajı brand adını taşır", () => {
    expect(() => BlockId("")).toThrow(/BlockId/);
  });
});
