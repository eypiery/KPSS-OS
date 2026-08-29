import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseMat01Content } from "./mat01-data";

const markdown = readFileSync(resolve(process.cwd(), "docs/content/matematik/MAT-01-temel-kavramlar.md"), "utf8");

describe("parseMat01Content", () => {
  it("MAT-01 kaynağının eğitim yapısını kayıpsız ayırır", () => {
    const content = parseMat01Content(markdown);

    expect(content.id).toBe("MAT-01");
    expect(content.mainTopic).toBe("Temel Kavramlar");
    expect(content.subtopics).toHaveLength(3);
    expect(content.objectives).toHaveLength(3);
    expect(content.ruleGroups.map((group) => group.statements.length)).toEqual([8, 5, 4, 6, 3]);
    expect(content.studySections).toHaveLength(5);
    expect(content.studySections.map((section) => section.bullets.length)).toEqual([1, 4, 3, 4, 3]);
    expect(content.summary).toHaveLength(6);
    expect(content.workbook).toHaveLength(14);
    expect(content.confusions).toHaveLength(5);
    expect(content.cautions).toHaveLength(5);
  });

  it("kritik kaynak ifadelerini değiştirmeden korur", () => {
    const content = parseMat01Content(markdown);

    expect(content.ruleGroups[0].statements).toContain("0 pozitif de negatif de değildir; işaretsizdir.");
    expect(content.ruleGroups[2].statements).toContain(
      "Aralarında asal: EBOB'ları 1 olan sayılar (ikisinin de asal olması gerekmez; ör. 4 ile 9).",
    );
    expect(content.workbook[13].answer).toBe(
      "Tektir — kuvvet almak teklik/çiftlik türünü değiştirmez.",
    );
  });
});
