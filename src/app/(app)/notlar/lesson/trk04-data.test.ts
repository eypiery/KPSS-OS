import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseTrk04Content, TRK04_NOTES_SLUG } from "./trk04-data";

describe("TRK-04 Sözel Mantık — Veri ve Parser Testleri", () => {
  const markdownPath = resolve(process.cwd(), "docs/content/turkce/TRK-04-sozel-mantik.md");
  const markdown = readFileSync(markdownPath, "utf-8");
  const data = parseTrk04Content(markdown);

  it("1. Konu ID ve slug doğru olmalı", () => {
    expect(data.id).toBe("TRK-04");
    expect(data.mainTopic).toBe("Sözel Mantık");
    expect(TRK04_NOTES_SLUG).toBe("TRK-04-sozel-mantik");
  });

  it("2. Öğrenme hedefleri ve ön koşullar eksiksiz olmalı", () => {
    expect(data.learningGoals).toHaveLength(2);
    expect(data.prerequisites).toEqual(["TRK-02 Cümlede Anlam"]);
    expect(data.nextTopics).toEqual(["TRK-05 Ses Bilgisi"]);
  });

  it("3. 5 temel problem tipi ve yaklaşımı tam olmalı", () => {
    expect(data.problemTypes).toHaveLength(5);
    const types = data.problemTypes.map((p) => p.type);
    expect(types).toContain("Sıralama");
    expect(types).toContain("Eşleştirme");
    expect(types).toContain("Gruplama");
    expect(types).toContain("Konumlandırma");
    expect(types).toContain("Kan bağı");
  });

  it("4. 8 adet workbook kartı eksiksiz ayrıştırılmalı", () => {
    expect(data.workbook).toHaveLength(8);
    for (const card of data.workbook) {
      expect(card.question.length).toBeGreaterThan(5);
      expect(card.answer.length).toBeGreaterThan(3);
    }
  });

  it("5. Karıştırılan bilgiler ve dikkat maddeleri tam olmalı", () => {
    expect(data.confusions).toHaveLength(4);
    expect(data.cautions).toHaveLength(5);
  });
});
