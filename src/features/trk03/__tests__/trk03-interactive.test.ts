import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseTrk03Content } from "@/app/(app)/notlar/lesson/trk03-data";

describe("TRK-03 Paragraf — Pedagojik Bütünlük ve İçerik Testleri", () => {
  const markdownPath = resolve(process.cwd(), "docs/content/turkce/TRK-03-paragraf.md");
  const markdown = readFileSync(markdownPath, "utf-8");
  const data = parseTrk03Content(markdown);

  it("1. Müfredat kimliği ve alt konu başlıkları doğru olmalı", () => {
    expect(data.id).toBe("TRK-03");
    expect(data.mainTopic).toBe("Paragraf");
    expect(data.subtopics).toHaveLength(4);
    expect(data.subtopics[0]).toContain("TRK-03.1");
    expect(data.subtopics[1]).toContain("TRK-03.2");
    expect(data.subtopics[2]).toContain("TRK-03.3");
    expect(data.subtopics[3]).toContain("TRK-03.4");
  });

  it("2. Konu vs Ana Düşünce vs Başlık ayrımı tam olmalı", () => {
    const rawText = data.rawNotes.join(" ");
    expect(rawText).toContain("Konu:");
    expect(rawText).toContain("Ana düşünce:");
    expect(rawText).toContain("Başlık:");
  });

  it("3. Paragraf yapısı (Giriş, Gelişme, Sonuç, Akış, Bölme) eksiksiz olmalı", () => {
    expect(data.structureKeys.length).toBeGreaterThanOrEqual(5);
    const types = data.structureKeys.map((s) => s.type);
    expect(types).toContain("Akışı bozan cümle");
    expect(types).toContain("İkiye bölme");
    expect(types).toContain("Sıralama");
  });

  it("4. 4 Anlatım Biçimi ve 6 Geliştirme Yolu rawNotes içinde yer almalı", () => {
    const notesStr = data.rawNotes.join(" ");
    expect(notesStr).toContain("açıklama, tartışma, betimleme");
    expect(notesStr).toContain("öyküleme");
    expect(notesStr).toContain("tanımlama, örnekleme, karşılaştırma");
    expect(notesStr).toContain("tanık gösterme");
  });

  it("5. Karıştırılan bilgiler 5 madde olmalı", () => {
    expect(data.confusions).toHaveLength(5);
    const titles = data.confusions.map((c) => c.title);
    expect(titles).toContain("Konu vs ana düşünce");
    expect(titles).toContain("Ana düşünce vs yardımcı düşünce");
    expect(titles).toContain("Betimleme vs öyküleme");
    expect(titles).toContain("Anlatım biçimi vs düşünceyi geliştirme yolu");
    expect(titles).toContain("Akışı bozan cümle vs giriş cümlesi");
  });

  it("6. Workbook aktif hatırlama destesi 10 kart olmalı", () => {
    expect(data.workbook).toHaveLength(10);
    for (const card of data.workbook) {
      expect(card.question.length).toBeGreaterThan(5);
      expect(card.answer.length).toBeGreaterThan(3);
    }
  });
});
