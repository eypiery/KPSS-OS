import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Çalışma Notlarım modülü — `docs/content/` tek doğruluk kaynağıdır.
 * Bu dosya markdown'ı yalnızca OKUR; hiçbir konu adı/dosya adı burada
 * hardcode edilmez, dizin taraması ile keşfedilir. Dosyalar değişirse
 * (yeni konu eklenir/silinir) uygulama bir sonraki istekte otomatik yansıtır.
 */
const CONTENT_ROOT = path.join(process.cwd(), "docs", "content");
const INDEX_FILENAME = "INDEX.md";

/** Route param'ları kullanıcıdan gelir; dizin dışına çıkışı (path traversal) engeller. */
function isSafeSlug(slug: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(slug);
}

export type SubjectFolder = { slug: string };
export type TopicFile = { slug: string };

/** `docs/content/` altındaki ders klasörlerini tarar (alt dizin = ders). */
export function listSubjectSlugs(): SubjectFolder[] {
  try {
    return fs
      .readdirSync(CONTENT_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => ({ slug: entry.name }))
      .sort((a, b) => a.slug.localeCompare(b.slug));
  } catch {
    return [];
  }
}

/** Bir ders klasöründeki konu dosyalarını tarar (INDEX.md hariç, dosya adı sırasıyla). */
export function listTopicSlugs(subjectSlug: string): TopicFile[] {
  if (!isSafeSlug(subjectSlug)) return [];
  const dir = path.join(CONTENT_ROOT, subjectSlug);

  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md") && entry.name !== INDEX_FILENAME)
      .map((entry) => ({ slug: entry.name.replace(/\.md$/, "") }))
      .sort((a, b) => a.slug.localeCompare(b.slug));
  } catch {
    return [];
  }
}

/** Bir konu dosyasının ham markdown içeriğini okur (eksiksiz — bölüm filtrelemesi yapılmaz). */
export function readTopicMarkdown(subjectSlug: string, topicSlug: string): string | null {
  if (!isSafeSlug(subjectSlug) || !isSafeSlug(topicSlug)) return null;

  const filePath = path.join(CONTENT_ROOT, subjectSlug, `${topicSlug}.md`);
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(path.resolve(CONTENT_ROOT) + path.sep)) return null;

  try {
    return fs.readFileSync(resolved, "utf8");
  } catch {
    return null;
  }
}

/** Markdown'ın ilk `# Başlık` satırını çıkarır; yoksa slug'ı okunur hâle çevirir. */
export function extractTitle(markdown: string, fallbackSlug: string): string {
  const match = markdown.match(/^#\s+(.+)$/m);
  if (match) return match[1].trim();
  return fallbackSlug.replace(/^[A-Z]+-\d+-/, "").replace(/-/g, " ");
}
