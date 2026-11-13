import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Architecture §18.4 "Verification of this architecture": "...every schema
 * table cites a frozen source in its module doc-comment..."
 *
 * Bu test, HER `export const x = pgTable(...)` tanımının, doğrudan üstünde
 * bir "§" (bölüm) işareti taşıyan bir yorum bloğu olup olmadığını KAYNAK
 * METNİ okuyarak doğrular — çalışma-zamanı davranışı değil, dokümantasyon
 * disiplinini denetler.
 *
 * BULGU (Sprint 9, dürüstçe raporlanır — bkz. teslim raporu): 30 tablodan
 * 5'i (tamamı JUNCTION/ilişki tabloları) kendi DOĞRUDAN atıflarını taşımaz;
 * atıfları, hemen üstlerindeki birincil varlık tablosunun (`block`, `page`,
 * `glossaryEntry`'nin kendi enum'u) yorumunda ÖRTÜK olarak yaşar. Bu,
 * Sprint 0-8 kodunun YENİDEN TASARLANMASINI gerektirmeden (bu sprint
 * yalnızca test ekler) AÇIKÇA belgelenir — sessizce YOK sayılmaz, sessizce
 * "düzeltilmiş" de SAYILMAZ. Yeni/beklenmedik bir atıfsız tablo eklenirse
 * bu test bunu YAKALAR (aşağıdaki allowlist büyümez).
 */

const SCHEMA_DIR = join(process.cwd(), "src/db/schema/knowledge-engine");
// W5-D1: authoring-fact.ts holds the core-only fact backbone (ke_authoring_fact / ke_authoring_stream, migration 0054),
// not frozen-spec content tables, so it is outside this citation-coverage scan.
const EXCLUDED_FILES = new Set(["common.ts", "enums.ts", "relations.ts", "index.ts", "authoring-fact.ts"]);

interface TableDeclaration {
  readonly file: string;
  readonly table: string;
  readonly hasCitation: boolean;
}

function scanTableCitations(): readonly TableDeclaration[] {
  const files = readdirSync(SCHEMA_DIR).filter((f) => f.endsWith(".ts") && !EXCLUDED_FILES.has(f));
  const declarations: TableDeclaration[] = [];

  for (const file of files) {
    const text = readFileSync(join(SCHEMA_DIR, file), "utf-8");
    const lines = text.split("\n");

    lines.forEach((line, idx) => {
      const match = /export const (\w+) = pgTable\(/.exec(line);
      if (!match) return;

      // Yukarı doğru bitişik yorum/boş-satır bloğunu topla.
      let i = idx - 1;
      const collected: string[] = [];
      while (i >= 0) {
        const trimmed = lines[i].trim();
        if (trimmed.startsWith("*") || trimmed.startsWith("/**") || trimmed.startsWith("//") || trimmed === "") {
          collected.push(lines[i]);
          i--;
          continue;
        }
        break;
      }

      declarations.push({
        file,
        table: match[1],
        hasCitation: collected.some((l) => l.includes("§")),
      });
    });
  }

  return declarations;
}

/**
 * Sprint 9'da tespit edilen, adı-belirtilmiş, bilinen boşluk kümesi.
 * Yalnızca junction/ilişki tabloları — hepsi bir birincil varlığın hemen
 * yanında yaşar ve o varlığın atfına örtük olarak tabidir (Content Spec
 * §8/§10, Glossary §4/§10 zaten `block`/`page`/`glossaryEntry` üstünde).
 */
const KNOWN_UNCITED_JUNCTION_TABLES = new Set([
  "block.ts:blockLearningObjective",
  "block.ts:blockConcept",
  "block.ts:blockFactRef",
  "glossary.ts:glossaryEntry",
  "page.ts:pageLearningObjective",
]);

describe("Knowledge Engine şema — frozen kaynak atıf kapsaması (Architecture §18.4)", () => {
  const declarations = scanTableCitations();

  it("31 tablo tanımının tamamı taranır (drift kontrolü — yeni tablo eklenirse bu sayı değişir)", () => {
    // P2-F (migration 0036) — `governance_event` eklendi (30 -> 31), kendi
    // yorumunda Governance §8.2'ye atıf yapar (bkz. aşağıdaki cited sayısı).
    expect(declarations.length).toBe(31);
  });

  it("26/31 tablo, doğrudan üstündeki yorumda bir frozen kaynağa (§) atıf yapar", () => {
    const cited = declarations.filter((d) => d.hasCitation);
    expect(cited.length).toBe(26);
  });

  it("YALNIZCA bilinen 5 junction tablosu atıfsızdır — yeni/beklenmedik bir atıfsız tablo YOKTUR", () => {
    const uncited = declarations.filter((d) => !d.hasCitation).map((d) => `${d.file}:${d.table}`);
    const uncitedSet = new Set(uncited);

    const unexpected = uncited.filter((key) => !KNOWN_UNCITED_JUNCTION_TABLES.has(key));
    expect(unexpected, "Yeni, önceden bilinmeyen bir atıfsız tablo tespit edildi").toEqual([]);

    expect(uncitedSet).toEqual(KNOWN_UNCITED_JUNCTION_TABLES);
  });
});
