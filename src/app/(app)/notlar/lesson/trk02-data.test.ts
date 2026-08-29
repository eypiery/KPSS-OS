import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseTrk02Content } from "./trk02-data";

describe("parseTrk02Content", () => {
  const markdownPath = resolve(process.cwd(), "docs/content/turkce/TRK-02-cumlede-anlam.md");
  const markdown = readFileSync(markdownPath, "utf-8");

  it("TRK-02 markdown dosyasını kayıpsız ve tam veri sözleşmesiyle ayrıştırmalı", () => {
    const data = parseTrk02Content(markdown);

    expect(data.id).toBe("TRK-02");
    expect(data.mainTopic).toBe("Cümlede Anlam");
    expect(data.subtopics).toEqual([
      "TRK-02.1 Cümle Yorumlama ve Kesin Yargı",
      "TRK-02.2 Cümleler Arası Anlam İlişkileri",
      "TRK-02.3 Örtülü Anlam",
    ]);

    expect(data.objectives).toHaveLength(3);
    expect(data.importance).toBe("Orta");
    expect(data.trend).toContain("Kesin yargı ve yargı-ilişkisi");

    expect(data.rawNotes).toHaveLength(10);
    expect(data.relationNotes).toHaveLength(5);

    expect(data.objectiveSubjectiveNotes).toHaveLength(3);
    expect(data.certaintyNotes).toHaveLength(2);
    expect(data.meaningRelations).toHaveLength(4);
    expect(data.impliedMeaningNotes).toHaveLength(1);
    expect(data.interpretationReflex).toContain("KESİN çıkan mı");

    expect(data.summary).toHaveLength(5);
    expect(data.workbook).toHaveLength(10);
    expect(data.confusions).toHaveLength(5);
    expect(data.cautions).toHaveLength(5);
  });

  it("kritik ayrım ve workbook içeriği tam olmalı", () => {
    const data = parseTrk02Content(markdown);

    const q1 = data.workbook[0];
    expect(q1.question).toContain("Nesnel cümle ile öznel cümleyi");
    expect(q1.answer).toContain("Kanıtlanabilirlik");

    const confusion1 = data.confusions[0];
    expect(confusion1.title).toBe("Nesnel vs öznel");
  });
});
