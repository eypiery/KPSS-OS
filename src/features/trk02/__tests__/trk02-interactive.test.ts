import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseTrk02Content } from "@/app/(app)/notlar/lesson/trk02-data";

describe("TRK-02 Cümlede Anlam — Veri ve Pedagojik Bütünlük Testleri", () => {
  const markdownPath = resolve(process.cwd(), "docs/content/turkce/TRK-02-cumlede-anlam.md");
  const markdown = readFileSync(markdownPath, "utf-8");
  const data = parseTrk02Content(markdown);

  it("1. Müfredat kimliği ve alt konu başlıkları doğru olmalı", () => {
    expect(data.id).toBe("TRK-02");
    expect(data.mainTopic).toBe("Cümlede Anlam");
    expect(data.subtopics).toHaveLength(3);
    expect(data.subtopics[0]).toContain("TRK-02.1");
    expect(data.subtopics[1]).toContain("TRK-02.2");
    expect(data.subtopics[2]).toContain("TRK-02.3");
  });

  it("2. Anlam ilişkileri tablosu (Neden, Amaç, Koşul, Karşılaştırma) tam olmalı", () => {
    expect(data.meaningRelations).toHaveLength(4);
    const relations = data.meaningRelations.map((r) => r.relation);
    expect(relations).toContain("Neden-sonuç");
    expect(relations).toContain("Amaç-sonuç");
    expect(relations).toContain("Koşul");
    expect(relations).toContain("Karşılaştırma");
  });

  it("3. Nesnel vs Öznel ve Kesinlik kuralları eksiksiz olmalı", () => {
    expect(data.objectiveSubjectiveNotes).toHaveLength(3);
    expect(data.certaintyNotes).toHaveLength(2);
    expect(data.certaintyNotes[1]).toContain("-meli/-malı");
  });

  it("4. Örtülü anlam ve cümle yorumu refleksi tam olmalı", () => {
    expect(data.impliedMeaningNotes).toHaveLength(1);
    expect(data.interpretationReflex).toContain("KESİN çıkan mı");
  });

  it("5. Karıştırılan bilgiler 5 madde olmalı", () => {
    expect(data.confusions).toHaveLength(5);
    const titles = data.confusions.map((c) => c.title);
    expect(titles).toContain("Nesnel vs öznel");
    expect(titles).toContain("Neden-sonuç vs amaç-sonuç");
    expect(titles).toContain("Kesin yargı vs olasılık");
    expect(titles).toContain("Örtülü anlam vs doğrudan anlam");
    expect(titles).toContain("Karşılaştırma vs neden-sonuç");
  });

  it("6. Workbook aktif hatırlama destesi 10 kart olmalı", () => {
    expect(data.workbook).toHaveLength(10);
    for (const card of data.workbook) {
      expect(card.question.length).toBeGreaterThan(5);
      expect(card.answer.length).toBeGreaterThan(2);
    }
  });
});
