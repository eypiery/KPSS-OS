import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseTrk04Content } from "@/app/(app)/notlar/lesson/trk04-data";

describe("TRK-04 Sözel Mantık — Pedagojik Bütünlük ve İçerik Testleri", () => {
  const markdownPath = resolve(process.cwd(), "docs/content/turkce/TRK-04-sozel-mantik.md");
  const markdown = readFileSync(markdownPath, "utf-8");
  const data = parseTrk04Content(markdown);

  it("1. Müfredat kimliği ve ana konu doğrulanmalı", () => {
    expect(data.id).toBe("TRK-04");
    expect(data.mainTopic).toBe("Sözel Mantık");
    expect(data.importance).toBe("Yüksek");
  });

  it("2. 5 Temel Soru Tipi eksiksiz yer almalı", () => {
    const types = data.problemTypes.map((p) => p.type);
    expect(types).toContain("Sıralama");
    expect(types).toContain("Eşleştirme");
    expect(types).toContain("Gruplama");
    expect(types).toContain("Konumlandırma");
    expect(types).toContain("Kan bağı");
  });

  it("3. 'kesinlikle doğrudur' ve 'olabilir' ayrımı yer almalı", () => {
    const summary = data.summaryParagraphs.join(" ");
    expect(summary).toContain("kesinlikle doğrudur");
    expect(summary).toContain("olabilir");
  });

  it("4. 4 Karıştırılan Bilgi maddesi tam olmalı", () => {
    expect(data.confusions).toHaveLength(4);
    const titles = data.confusions.map((c) => c.title);
    expect(titles.some((t) => t.includes("Kesinlikle doğru"))).toBe(true);
    expect(titles.some((t) => t.includes("Kesin ipucu"))).toBe(true);
    expect(titles.some((t) => t.includes("Sıralama yönü"))).toBe(true);
    expect(titles.some((t) => t.includes("Olumlu vs olumsuz"))).toBe(true);
  });

  it("5. 5 Dikkat maddesi tam olmalı", () => {
    expect(data.cautions).toHaveLength(5);
  });

  it("6. Workbook aktif hatırlama destesi 8 kart olmalı", () => {
    expect(data.workbook).toHaveLength(8);
    for (const card of data.workbook) {
      expect(card.question.length).toBeGreaterThan(5);
      expect(card.answer.length).toBeGreaterThan(3);
    }
  });
});
