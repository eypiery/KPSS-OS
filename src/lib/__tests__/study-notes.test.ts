import { describe, expect, it } from "vitest";
import { extractTitle, listSubjectSlugs, listTopicSlugs, readTopicMarkdown } from "../study-notes";

describe("study-notes (docs/content okuma katmanı)", () => {
  it("gerçek docs/content altındaki 5 ders klasörünü keşfeder", () => {
    const slugs = listSubjectSlugs().map((s) => s.slug);
    expect(slugs).toEqual(
      expect.arrayContaining(["matematik", "turkce", "tarih", "cografya", "vatandaslik"]),
    );
    expect(slugs).toHaveLength(5);
  });

  it("bir ders klasöründeki konuları INDEX.md hariç, dosya adı sırasıyla döner", () => {
    const topics = listTopicSlugs("matematik");
    expect(topics.length).toBeGreaterThan(0);
    expect(topics.some((t) => t.slug === "INDEX")).toBe(false);
    expect(topics[0].slug).toBe("MAT-01-temel-kavramlar");
    // Dosya adı sırası == sayısal sıra (iki haneli zero-pad sayesinde).
    const sorted = [...topics].sort((a, b) => a.slug.localeCompare(b.slug));
    expect(topics).toEqual(sorted);
  });

  it("var olmayan ders/konu için boş/null döner (crash etmez)", () => {
    expect(listTopicSlugs("olmayan-ders")).toEqual([]);
    expect(readTopicMarkdown("matematik", "MAT-99-yok")).toBeNull();
    expect(readTopicMarkdown("olmayan-ders", "MAT-01-temel-kavramlar")).toBeNull();
  });

  it("path traversal denemelerini reddeder", () => {
    expect(readTopicMarkdown("../../etc", "passwd")).toBeNull();
    expect(readTopicMarkdown("matematik", "../../../etc/passwd")).toBeNull();
    expect(listTopicSlugs("../../etc")).toEqual([]);
  });

  it("gerçek bir konu dosyasını okur ve başlığını çıkarır", () => {
    const md = readTopicMarkdown("matematik", "MAT-01-temel-kavramlar");
    expect(md).not.toBeNull();
    expect(md).toContain("## Ham Not");

    const title = extractTitle(md!, "MAT-01-temel-kavramlar");
    expect(title.length).toBeGreaterThan(0);
    expect(title).not.toMatch(/^#/);
  });

  it("başlık satırı yoksa slug'dan okunur bir başlık üretir", () => {
    const title = extractTitle("içerik ama başlık yok", "MAT-13-problemler");
    expect(title).toBe("problemler");
  });
});
