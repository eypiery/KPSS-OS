export const TRK01_NOTES_SLUG = "TRK-01-sozcukte-anlam";

export type Trk01MeaningRelation = {
  relation: string;
  criterion: string;
  example: string;
};

export type Trk01NamedNote = {
  title: string;
  detail: string;
};

export type Trk01WorkbookCard = {
  question: string;
  answer: string;
};

export type Trk01Content = {
  id: string;
  mainTopic: string;
  subtopics: string[];
  objectives: string[];
  importance: string;
  trend: string;
  trendNote: string;
  /** Ham Not üst seviye maddeleri (Anlam ilişkileri başlığı hariç, bkz. `relationNotes`). */
  rawNotes: string[];
  /** Ham Not > "Anlam ilişkileri:" altındaki 4 alt madde (tablo satırlarından daha ayrıntılı). */
  relationNotes: string[];
  /** Çalışma Notu 1. Anlam Türleri maddeleri. */
  meaningTypes: string[];
  /** Çalışma Notu 2. Anlam İlişkileri tablosu. */
  meaningRelations: Trk01MeaningRelation[];
  meaningRelationsNote: string;
  /** Çalışma Notu 3. Kalıplaşmış Sözler maddeleri. */
  fixedExpressions: string[];
  /** Çalışma Notu 4. Ayırt Etme Refleksi. */
  contextReflex: string;
  summary: string[];
  workbook: Trk01WorkbookCard[];
  confusions: Trk01NamedNote[];
  cautions: string[];
};

function getSection(markdown: string, heading: string): string {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const marker = `## ${heading}\n`;
  const start = normalized.indexOf(marker);
  if (start === -1) throw new Error(`TRK-01 bölüm bulunamadı: ${heading}`);

  const bodyStart = start + marker.length;
  const nextHeading = normalized.indexOf("\n## ", bodyStart);
  const section = normalized.slice(bodyStart, nextHeading === -1 ? undefined : nextHeading).trim();
  if (!section) throw new Error(`TRK-01 bölüm bulunamadı: ${heading}`);
  return section;
}

function getPlainSectionValue(markdown: string, heading: string): string {
  return getSection(markdown, heading).split(/\r?\n/)[0]?.trim() ?? "";
}

function stripBold(value: string): string {
  return value.replace(/\*\*/g, "");
}

function parseTopLevelBullets(value: string): string[] {
  return [...value.matchAll(/^-\s+(.+)$/gm)].map((match) => stripBold(match[1].trim()));
}

function parseNestedBullets(value: string): string[] {
  return [...value.matchAll(/^ {2}-\s+(.+)$/gm)].map((match) => stripBold(match[1].trim()));
}

function parseNamedNotes(value: string): Trk01NamedNote[] {
  return [...value.matchAll(/^-\s+\*\*(.+?):\*\*\s*(.+)$/gm)].map((match) => ({
    title: match[1].trim(),
    detail: match[2].trim(),
  }));
}

function parseWorkbook(value: string): Trk01WorkbookCard[] {
  return [...value.matchAll(/^\d+\.\s+\*\*S:\*\*\s*(.*?)\s+\*\*C:\*\*\s*(.*?)\s*$/gm)].map((match) => ({
    question: match[1].trim(),
    answer: match[2].trim(),
  }));
}

function parseParagraphs(value: string): string[] {
  return value
    .split(/\r?\n\s*\r?\n/)
    .map((paragraph) => paragraph.replace(/\r?\n/g, " ").trim())
    .filter(Boolean);
}

/** `## Çalışma Notu` içindeki `### N. Başlık` alt bölümlerini gövdesiyle ayırır. */
function splitStudySubsections(value: string): { title: string; body: string }[] {
  const headings = [...value.matchAll(/^###\s+\d+\.\s+(.+)$/gm)];

  return headings.map((heading, index) => {
    const bodyStart = (heading.index ?? 0) + heading[0].length;
    const bodyEnd = headings[index + 1]?.index ?? value.length;
    return { title: heading[1].trim(), body: value.slice(bodyStart, bodyEnd).trim() };
  });
}

function parseMeaningRelations(value: string): Trk01MeaningRelation[] {
  const rows = [...value.matchAll(/^\|(.+)\|$/gm)]
    .map((match) => match[1].split("|").map((cell) => cell.trim()))
    .filter((cells) => cells[0] !== "İlişki" && !cells[0].startsWith("---"));

  return rows.map(([relation, criterion, example]) => ({ relation, criterion, example }));
}

export function parseTrk01Content(markdown: string): Trk01Content {
  const hamNot = getSection(markdown, "Ham Not");
  const rawNotesAll = parseTopLevelBullets(hamNot);
  const rawNotes = rawNotesAll.filter((line) => line !== "Anlam ilişkileri:");
  const relationNotes = parseNestedBullets(hamNot);

  const studyNote = getSection(markdown, "Çalışma Notu");
  const [meaningTypesSection, meaningRelationsSection, fixedExpressionsSection, contextReflexSection] =
    splitStudySubsections(studyNote);

  if (!meaningTypesSection || !meaningRelationsSection || !fixedExpressionsSection || !contextReflexSection) {
    throw new Error("TRK-01 Çalışma Notu 4 alt bölüm olmalı.");
  }

  const meaningRelations = parseMeaningRelations(meaningRelationsSection.body);
  const meaningRelationsNote = parseTopLevelBullets(meaningRelationsSection.body)[0] ?? "";

  const subtopics = parseTopLevelBullets(getSection(markdown, "Alt Konular"));
  const objectives = parseTopLevelBullets(getSection(markdown, "Öğrenme Hedefleri"));
  const summary = parseParagraphs(getSection(markdown, "Konu Özeti"));
  const workbook = parseWorkbook(getSection(markdown, "Workbook Kartları"));
  const confusions = parseNamedNotes(getSection(markdown, "Karıştırılan Bilgiler"));
  const cautions = parseTopLevelBullets(getSection(markdown, "Dikkat Edilecek Noktalar"));

  if (rawNotes.length !== 13) throw new Error(`TRK-01 Ham Not üst madde sayısı 13 olmalı; bulunan: ${rawNotes.length}`);
  if (relationNotes.length !== 4) throw new Error(`TRK-01 Anlam ilişkileri alt madde sayısı 4 olmalı; bulunan: ${relationNotes.length}`);
  if (subtopics.length !== 3) throw new Error(`TRK-01 alt konu sayısı 3 olmalı; bulunan: ${subtopics.length}`);
  if (objectives.length !== 3) throw new Error(`TRK-01 öğrenme hedefi sayısı 3 olmalı; bulunan: ${objectives.length}`);
  if (meaningRelations.length !== 4) throw new Error(`TRK-01 anlam ilişkisi tablo satırı 4 olmalı; bulunan: ${meaningRelations.length}`);
  if (summary.length !== 4) throw new Error(`TRK-01 konu özeti paragraf sayısı 4 olmalı; bulunan: ${summary.length}`);
  if (workbook.length !== 11) throw new Error(`TRK-01 workbook kartı sayısı 11 olmalı; bulunan: ${workbook.length}`);
  if (confusions.length !== 5) throw new Error(`TRK-01 karıştırılan bilgi sayısı 5 olmalı; bulunan: ${confusions.length}`);
  if (cautions.length !== 5) throw new Error(`TRK-01 dikkat noktası sayısı 5 olmalı; bulunan: ${cautions.length}`);

  const trendSection = getSection(markdown, "Son 10+ Yıl Soru Eğilimi");
  const trendLines = trendSection.split(/\r?\n/).filter(Boolean);

  return {
    id: getPlainSectionValue(markdown, "Konu Kimliği"),
    mainTopic: getPlainSectionValue(markdown, "Ana Konu"),
    subtopics,
    objectives,
    importance: getPlainSectionValue(markdown, "KPSS Önemi"),
    trend: trendLines[0]?.trim() ?? "",
    trendNote: trendLines
      .slice(1)
      .join(" ")
      .replace(/^>\s*/, "")
      .replace(/^Not:\s*/, "")
      .trim(),
    rawNotes,
    relationNotes,
    meaningTypes: parseTopLevelBullets(meaningTypesSection.body),
    meaningRelations,
    meaningRelationsNote,
    fixedExpressions: parseTopLevelBullets(fixedExpressionsSection.body),
    contextReflex: parseTopLevelBullets(contextReflexSection.body)[0] ?? "",
    summary,
    workbook,
    confusions,
    cautions,
  };
}
