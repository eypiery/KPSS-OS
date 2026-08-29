import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseMat02Content } from "./mat02-data";

const markdown = readFileSync(
  resolve(process.cwd(), "docs/content/matematik/MAT-02-sayi-basamaklari.md"),
  "utf8",
);

describe("parseMat02Content", () => {
  it("MAT-02 kaynağının bütün eğitim bloklarını kayıpsız ayırır", () => {
    const content = parseMat02Content(markdown);

    expect(content.id).toBe("MAT-02");
    expect(content.mainTopic).toBe("Sayı Basamakları");
    expect(content.objectives).toHaveLength(2);
    expect(content.prerequisites).toEqual(["MAT-01 Temel Kavramlar"]);
    expect(content.nextTopics).toEqual(["MAT-03 Bölme ve Bölünebilme"]);
    expect(content.rawNotes).toHaveLength(12);
    expect(content.rawNoteIntro).toBe(
      "Kaynak tabanı: MEB notları + KPSS yayın anlatımları (çoklu kaynak; çelişki yok).",
    );
    expect(content.studySections).toHaveLength(4);
    expect(content.studySections.map((section) => section.bullets.length)).toEqual([2, 2, 3, 2]);
    expect(content.summary).toHaveLength(4);
    expect(content.workbook).toHaveLength(10);
    expect(content.confusions).toHaveLength(4);
    expect(content.cautions).toHaveLength(4);
    expect(content.resources).toHaveLength(4);
    expect(content.editorChecklist).toEqual([
      "Kaynak doğrulandı",
      "Alt konular tamam",
      "Eksik bilgi yok",
      "KPSS dışı bilgi yok",
      "Workbook üretimine hazır",
    ]);
  });

  it("konunun kritik formül ve koşullarını değiştirmeden korur", () => {
    const content = parseMat02Content(markdown);

    expect(content.studySections[1]?.bullets).toContain(
      "ab = 10a + b · abc = 100a + 10b + c.",
    );
    expect(content.studySections[2]?.bullets).toEqual([
      "ab + ba = 11(a+b) → toplam daima 11'in katı.",
      "ab − ba = 9(a−b) → fark daima 9'un katı.",
      "abc − cba = 99(a−c).",
    ]);
    expect(content.workbook[7]?.answer).toContain("102");
    expect(content.confusions[2]?.detail).toContain("100'ün rakamları farklı değildir");
  });
});
