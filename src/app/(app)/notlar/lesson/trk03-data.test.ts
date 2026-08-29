import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseTrk03Content, TRK03_NOTES_SLUG } from "./trk03-data";

describe("TRK-03 Paragraf — Veri ve Parser Testleri", () => {
  const markdownPath = resolve(process.cwd(), "docs/content/turkce/TRK-03-paragraf.md");
  const markdown = readFileSync(markdownPath, "utf-8");
  const data = parseTrk03Content(markdown);

  it("1. Konu ID ve slug doğru olmalı", () => {
    expect(data.id).toBe("TRK-03");
    expect(data.mainTopic).toBe("Paragraf");
    expect(TRK03_NOTES_SLUG).toBe("TRK-03-paragraf");
  });

  it("2. Alt konular ve öğrenme hedefleri eksiksiz olmalı", () => {
    expect(data.subtopics).toHaveLength(4);
    expect(data.subtopics[0]).toContain("TRK-03.1 Ana Düşünce ve Konu");
    expect(data.subtopics[1]).toContain("TRK-03.2 Yardımcı Düşünce");
    expect(data.subtopics[2]).toContain("TRK-03.3 Paragraf Yapısı");
    expect(data.subtopics[3]).toContain("TRK-03.4 Anlatım Teknikleri");

    expect(data.learningGoals).toHaveLength(4);
  });

  it("3. Ön koşul ve sonraki konu zinciri doğru olmalı", () => {
    expect(data.prerequisites).toEqual(["TRK-02 Cümlede Anlam"]);
    expect(data.nextTopics).toEqual(["TRK-04 Sözel Mantık"]);
  });

  it("4. Soru tipleri ve anahtarlar tam olmalı", () => {
    expect(data.structureKeys.length).toBeGreaterThanOrEqual(5);
    const types = data.structureKeys.map((s) => s.type);
    expect(types).toContain("Akışı bozan cümle");
    expect(types).toContain("İkiye bölme");
    expect(types).toContain("Sıralama");
  });

  it("5. 10 adet workbook kartı eksiksiz ayrıştırılmalı", () => {
    expect(data.workbook).toHaveLength(10);
    for (const card of data.workbook) {
      expect(card.question.length).toBeGreaterThan(5);
      expect(card.answer.length).toBeGreaterThan(3);
    }
  });

  it("6. Karıştırılan bilgiler ve dikkat maddeleri tam olmalı", () => {
    expect(data.confusions).toHaveLength(5);
    expect(data.cautions).toHaveLength(5);
  });
});
