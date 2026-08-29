export const MAT01_NOTES_SLUG = "MAT-01-temel-kavramlar";

export type Mat01WorkbookCard = {
  question: string;
  answer: string;
};

export type Mat01NamedNote = {
  title: string;
  detail: string;
};

export type Mat01StudySection = {
  index: number;
  title: string;
  bullets: string[];
};

export type Mat01RuleGroup = {
  key: "sets" | "parity" | "primes" | "sequences" | "factorial";
  title: string;
  statements: string[];
};

export type Mat01Content = {
  id: string;
  mainTopic: string;
  subtopics: string[];
  objectives: string[];
  prerequisites: string[];
  nextTopics: string[];
  importance: string;
  trend: string;
  trendNote: string;
  ruleGroups: Mat01RuleGroup[];
  studySections: Mat01StudySection[];
  summary: string[];
  workbook: Mat01WorkbookCard[];
  confusions: Mat01NamedNote[];
  cautions: string[];
};

const RULE_GROUP_STARTS: Array<Pick<Mat01RuleGroup, "key" | "title"> & { marker: string }> = [
  { key: "sets", title: "Sayı dili ve kümeler", marker: "Rakam:" },
  { key: "parity", title: "Teklik-çiftlik", marker: "Çift sayı:" },
  { key: "primes", title: "Asallık", marker: "Asal sayı:" },
  { key: "sequences", title: "Ardışık sayılar", marker: "Ardışık tam sayılar:" },
  { key: "factorial", title: "Faktöriyel", marker: "Faktöriyel:" },
];

function getSection(markdown: string, heading: string): string {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const marker = `## ${heading}\n`;
  const start = normalized.indexOf(marker);
  if (start === -1) throw new Error(`MAT-01 bölüm bulunamadı: ${heading}`);

  const bodyStart = start + marker.length;
  const nextHeading = normalized.indexOf("\n## ", bodyStart);
  const section = normalized.slice(bodyStart, nextHeading === -1 ? undefined : nextHeading).trim();
  if (!section) throw new Error(`MAT-01 bölüm bulunamadı: ${heading}`);
  return section;
}

function getPlainSectionValue(markdown: string, heading: string): string {
  return getSection(markdown, heading).split(/\r?\n/)[0]?.trim() ?? "";
}

function parseBullets(value: string): string[] {
  return [...value.matchAll(/^-\s+(.+)$/gm)].map((match) => match[1].trim());
}

function parseParagraphs(value: string): string[] {
  return value
    .split(/\r?\n\s*\r?\n/)
    .map((paragraph) => paragraph.replace(/\r?\n/g, " ").trim())
    .filter(Boolean);
}

function parseStudySections(value: string): Mat01StudySection[] {
  const headings = [...value.matchAll(/^###\s+(.+)$/gm)];

  return headings.map((heading, index) => {
    const bodyStart = (heading.index ?? 0) + heading[0].length;
    const bodyEnd = headings[index + 1]?.index ?? value.length;
    const notes = value
      .slice(bodyStart, bodyEnd)
      .split(/\r?\n/)
      .map((line) => line.replace(/^-\s+/, "").trim())
      .filter(Boolean);

    return {
      index: index + 1,
      title: heading[1].replace(/^\d+\.\s*/, "").trim(),
      bullets: notes,
    };
  });
}

function parseNamedNotes(value: string): Mat01NamedNote[] {
  return [...value.matchAll(/^-\s+\*\*(.+?):\*\*\s*(.+)$/gm)].map((match) => ({
    title: match[1].trim(),
    detail: match[2].trim(),
  }));
}

function parseWorkbook(value: string): Mat01WorkbookCard[] {
  return [...value.matchAll(/^\d+\.\s+\*\*S:\*\*\s*(.*?)\s+\*\*C:\*\*\s*(.*?)\s*$/gm)].map((match) => ({
    question: match[1].trim(),
    answer: match[2].trim(),
  }));
}

function groupRawNotes(statements: string[]): Mat01RuleGroup[] {
  return RULE_GROUP_STARTS.map((group, index) => {
    const start = statements.findIndex((statement) => statement.startsWith(group.marker));
    const nextMarker = RULE_GROUP_STARTS[index + 1]?.marker;
    const end = nextMarker ? statements.findIndex((statement) => statement.startsWith(nextMarker)) : statements.length;

    if (start === -1 || end === -1 || end <= start) {
      throw new Error(`MAT-01 ham not grubu ayrıştırılamadı: ${group.title}`);
    }

    return { key: group.key, title: group.title, statements: statements.slice(start, end) };
  });
}

export function parseMat01Content(markdown: string): Mat01Content {
  const rawNotes = parseBullets(getSection(markdown, "Ham Not"));
  const studySections = parseStudySections(getSection(markdown, "Çalışma Notu"));
  const workbook = parseWorkbook(getSection(markdown, "Workbook Kartları"));

  if (rawNotes.length !== 26) {
    throw new Error(`MAT-01 ham not sayısı 26 olmalı; bulunan: ${rawNotes.length}`);
  }
  if (studySections.length !== 5) {
    throw new Error(`MAT-01 çalışma notu bölümü 5 olmalı; bulunan: ${studySections.length}`);
  }
  if (workbook.length !== 14) {
    throw new Error(`MAT-01 workbook kartı sayısı 14 olmalı; bulunan: ${workbook.length}`);
  }

  const trendSection = getSection(markdown, "Son 10+ Yıl Soru Eğilimi");
  const trendLines = trendSection.split(/\r?\n/).filter(Boolean);

  return {
    id: getPlainSectionValue(markdown, "Konu Kimliği"),
    mainTopic: getPlainSectionValue(markdown, "Ana Konu"),
    subtopics: parseBullets(getSection(markdown, "Alt Konular")),
    objectives: parseBullets(getSection(markdown, "Öğrenme Hedefleri")),
    prerequisites: parseBullets(getSection(markdown, "Ön Koşullar")),
    nextTopics: parseBullets(getSection(markdown, "Sonraki Konular")),
    importance: getPlainSectionValue(markdown, "KPSS Önemi"),
    trend: trendLines[0]?.trim() ?? "",
    trendNote: trendLines
      .slice(1)
      .join(" ")
      .replace(/^>\s*/, "")
      .replace(/^Not:\s*/, "")
      .trim(),
    ruleGroups: groupRawNotes(rawNotes),
    studySections,
    summary: parseParagraphs(getSection(markdown, "Konu Özeti")),
    workbook,
    confusions: parseNamedNotes(getSection(markdown, "Karıştırılan Bilgiler")),
    cautions: parseBullets(getSection(markdown, "Dikkat Edilecek Noktalar")),
  };
}
