export const TRK02_NOTES_SLUG = "TRK-02-cumlede-anlam";

export type Trk02MeaningRelation = {
  relation: string;
  cue: string;
  note: string;
};

export type Trk02NamedNote = {
  title: string;
  detail: string;
};

export type Trk02WorkbookCard = {
  question: string;
  answer: string;
};

export type Trk02Content = {
  id: string;
  mainTopic: string;
  subtopics: string[];
  objectives: string[];
  importance: string;
  trend: string;
  trendNote: string;
  /** Ham Not üst seviye maddeleri (Anlam ilişkileri başlığı hariç, bkz. `relationNotes`). */
  rawNotes: string[];
  /** Ham Not > "Anlam ilişkileri (cümleler/cümle içi):" altındaki 5 alt madde. */
  relationNotes: string[];
  /** Çalışma Notu 1. Nesnel vs Öznel maddeleri. */
  objectiveSubjectiveNotes: string[];
  /** Çalışma Notu 2. Kesinlik maddeleri. */
  certaintyNotes: string[];
  /** Çalışma Notu 3. Anlam İlişkileri tablosu. */
  meaningRelations: Trk02MeaningRelation[];
  /** Çalışma Notu 4. Örtülü Anlam maddeleri. */
  impliedMeaningNotes: string[];
  /** Çalışma Notu 5. Cümle Yorumu Refleksi. */
  interpretationReflex: string;
  summary: string[];
  workbook: Trk02WorkbookCard[];
  confusions: Trk02NamedNote[];
  cautions: string[];
};

function getSection(markdown: string, heading: string): string {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const marker = `## ${heading}\n`;
  const start = normalized.indexOf(marker);
  if (start === -1) throw new Error(`TRK-02 bölüm bulunamadı: ${heading}`);

  const bodyStart = start + marker.length;
  const nextHeading = normalized.indexOf("\n## ", bodyStart);
  const section = normalized.slice(bodyStart, nextHeading === -1 ? undefined : nextHeading).trim();
  if (!section) throw new Error(`TRK-02 bölüm bulunamadı: ${heading}`);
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

function parseNamedNotes(value: string): Trk02NamedNote[] {
  return [...value.matchAll(/^-\s+\*\*(.+?):\*\*\s*(.+)$/gm)].map((match) => ({
    title: match[1].trim(),
    detail: match[2].trim(),
  }));
}

function parseWorkbook(value: string): Trk02WorkbookCard[] {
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

function parseMeaningRelations(value: string): Trk02MeaningRelation[] {
  const rows = [...value.matchAll(/^\|(.+)\|$/gm)]
    .map((match) => match[1].split("|").map((cell) => cell.trim()))
    .filter((cells) => cells[0] !== "İlişki" && !cells[0].startsWith("---"));

  return rows.map(([relation, cue, note]) => ({ relation, cue, note }));
}

export function parseTrk02Content(markdown: string): Trk02Content {
  const hamNot = getSection(markdown, "Ham Not");
  const rawNotesAll = parseTopLevelBullets(hamNot);
  const rawNotes = rawNotesAll.filter((line) => !line.startsWith("Anlam ilişkileri"));
  const relationNotes = parseNestedBullets(hamNot);

  const studyNote = getSection(markdown, "Çalışma Notu");
  const [
    objSubSection,
    certaintySection,
    relationsSection,
    impliedSection,
    reflexSection,
  ] = splitStudySubsections(studyNote);

  if (!objSubSection || !certaintySection || !relationsSection || !impliedSection || !reflexSection) {
    throw new Error("TRK-02 Çalışma Notu 5 alt bölüm olmalı.");
  }

  const meaningRelations = parseMeaningRelations(relationsSection.body);

  const subtopics = parseTopLevelBullets(getSection(markdown, "Alt Konular"));
  const objectives = parseTopLevelBullets(getSection(markdown, "Öğrenme Hedefleri"));
  const summary = parseParagraphs(getSection(markdown, "Konu Özeti"));
  const workbook = parseWorkbook(getSection(markdown, "Workbook Kartları"));
  const confusions = parseNamedNotes(getSection(markdown, "Karıştırılan Bilgiler"));
  const cautions = parseTopLevelBullets(getSection(markdown, "Dikkat Edilecek Noktalar"));

  if (rawNotes.length !== 10) throw new Error(`TRK-02 Ham Not üst madde sayısı 10 olmalı; bulunan: ${rawNotes.length}`);
  if (relationNotes.length !== 5) throw new Error(`TRK-02 Anlam ilişkileri alt madde sayısı 5 olmalı; bulunan: ${relationNotes.length}`);
  if (subtopics.length !== 3) throw new Error(`TRK-02 alt konu sayısı 3 olmalı; bulunan: ${subtopics.length}`);
  if (objectives.length !== 3) throw new Error(`TRK-02 öğrenme hedefi sayısı 3 olmalı; bulunan: ${objectives.length}`);
  if (meaningRelations.length !== 4) throw new Error(`TRK-02 anlam ilişkisi tablo satırı 4 olmalı; bulunan: ${meaningRelations.length}`);
  if (summary.length !== 5) throw new Error(`TRK-02 konu özeti paragraf sayısı 5 olmalı; bulunan: ${summary.length}`);
  if (workbook.length !== 10) throw new Error(`TRK-02 workbook kartı sayısı 10 olmalı; bulunan: ${workbook.length}`);
  if (confusions.length !== 5) throw new Error(`TRK-02 karıştırılan bilgi sayısı 5 olmalı; bulunan: ${confusions.length}`);
  if (cautions.length !== 5) throw new Error(`TRK-02 dikkat noktası sayısı 5 olmalı; bulunan: ${cautions.length}`);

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
    objectiveSubjectiveNotes: parseTopLevelBullets(objSubSection.body),
    certaintyNotes: parseTopLevelBullets(certaintySection.body),
    meaningRelations,
    impliedMeaningNotes: parseTopLevelBullets(impliedSection.body),
    interpretationReflex: parseTopLevelBullets(reflexSection.body)[0] ?? "",
    summary,
    workbook,
    confusions,
    cautions,
  };
}
