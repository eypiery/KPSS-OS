import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseTrk01Content } from "./trk01-data";

const markdown = readFileSync(resolve(process.cwd(), "docs/content/turkce/TRK-01-sozcukte-anlam.md"), "utf8");

describe("parseTrk01Content", () => {
  it("TRK-01 kaynağının eğitim yapısını kayıpsız ayırır", () => {
    const content = parseTrk01Content(markdown);

    expect(content.id).toBe("TRK-01");
    expect(content.mainTopic).toBe("Sözcükte Anlam");
    expect(content.subtopics).toHaveLength(3);
    expect(content.objectives).toHaveLength(3);
    expect(content.rawNotes).toHaveLength(13);
    expect(content.relationNotes).toHaveLength(4);
    expect(content.meaningTypes).toHaveLength(5);
    expect(content.meaningRelations).toHaveLength(4);
    expect(content.fixedExpressions).toHaveLength(5);
    expect(content.summary).toHaveLength(4);
    expect(content.workbook).toHaveLength(11);
    expect(content.confusions).toHaveLength(5);
    expect(content.cautions).toHaveLength(5);
  });

  it("kritik kaynak ifadelerini değiştirmeden korur", () => {
    const content = parseTrk01Content(markdown);

    expect(content.rawNotes).toContain('Somuttan soyuta aktarma (mecaz yoluyla): "yükü ağır" → "sorumluluğu ağır".');
    expect(content.relationNotes).toContain(
      "Eş sesli (sesteş): yazılış/okunuş aynı, anlam farklı (yüz: sayı / surat / yüzmek eylemi). Düzeltme işareti alanlar sesteş değildir (kar-kâr).",
    );
    expect(content.meaningRelations).toContainEqual({
      relation: "Eş sesli (sesteş)",
      criterion: "yazılış aynı, anlam farklı",
      example: "yüz (sayı/surat)",
    });
    expect(content.fixedExpressions).toContain("Atasözü: öğüt/yargı bildirir, deneyim ürünü (Son pişmanlık fayda etmez).");
    expect(content.contextReflex).toBe(
      "Sözcük gerçek anlamda mı mecaz mı? Cümledeki BAĞLAM belirler; aynı sözcük bir cümlede gerçek, başkasında mecaz olabilir.",
    );
    expect(content.workbook[6]).toEqual({
      question: '"Etekleri zil çalmak" ifadesi hangi kalıplaşmış söz türüdür ve anlamı nedir?',
      answer: 'Deyim; "çok sevinmek" anlamındadır.',
    });
    expect(content.confusions[1]).toEqual({
      title: "Deyim vs atasözü",
      detail: 'atasözü öğüt/yargı verir, deyim vermez; "yargı var mı" ölçütüyle ayrılır.',
    });
    expect(content.cautions).toContain(
      'Sesteşlik sorularında düzeltme işaretli çiftler (âlem-alem, âdet-adet) tuzak olarak verilir; bunlar sesteş değildir.',
    );
  });
});
