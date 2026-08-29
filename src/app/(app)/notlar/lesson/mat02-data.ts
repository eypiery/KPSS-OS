export const MAT02_NOTES_SLUG = "MAT-02-sayi-basamaklari";

export type Mat02WorkbookCard = {
  question: string;
  answer: string;
};

export type Mat02NamedNote = {
  title: string;
  detail: string;
};

export type Mat02StudySection = {
  index: number;
  title: string;
  bullets: string[];
};

export type Mat02ResourceGroup = {
  title: string;
  items: string[];
};

export type Mat02Content = {
  id: string;
  mainTopic: string;
  subtopics: string[];
  objectives: string[];
  prerequisites: string[];
  nextTopics: string[];
  importance: string;
  trend: string;
  trendNote: string;
  resources: Mat02ResourceGroup[];
  rawNoteIntro: string;
  rawNotes: string[];
  studySections: Mat02StudySection[];
  summary: string[];
  workbook: Mat02WorkbookCard[];
  confusions: Mat02NamedNote[];
  cautions: string[];
  editorChecklist: string[];
};

function cleanInlineMarkdown(value: string) {
  return value.replace(/\*\*/g, "").replace(/\*/g, "").replace(/`/g, "").trim();
}

function getSection(markdown: string, heading: string) {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const marker = `## ${heading}\n`;
  const start = normalized.indexOf(marker);
  if (start === -1) throw new Error(`MAT-02 bölümü bulunamadı: ${heading}`);

  const bodyStart = start + marker.length;
  const nextHeading = normalized.indexOf("\n## ", bodyStart);
  const section = normalized.slice(bodyStart, nextHeading === -1 ? undefined : nextHeading).trim();
  if (!section) throw new Error(`MAT-02 bölümü boş: ${heading}`);
  return section;
}

function getPlainSectionValue(markdown: string, heading: string) {
  return cleanInlineMarkdown(getSection(markdown, heading).split(/\r?\n/)[0] ?? "");
}

function parseBullets(value: string) {
  return [...value.matchAll(/^-\s+(.+)$/gm)].map((match) => cleanInlineMarkdown(match[1]));
}

function parseParagraphs(value: string) {
  return value
    .split(/\r?\n\s*\r?\n/)
    .map((paragraph) => cleanInlineMarkdown(paragraph.replace(/\r?\n/g, " ")))
    .filter(Boolean);
}

function parseStudySections(value: string): Mat02StudySection[] {
  const headings = [...value.matchAll(/^###\s+(.+)$/gm)];

  return headings.map((heading, index) => {
    const bodyStart = (heading.index ?? 0) + heading[0].length;
    const bodyEnd = headings[index + 1]?.index ?? value.length;

    return {
      index: index + 1,
      title: cleanInlineMarkdown(heading[1].replace(/^\d+\.\s*/, "")),
      bullets: parseBullets(value.slice(bodyStart, bodyEnd)),
    };
  });
}

function parseNamedNotes(value: string): Mat02NamedNote[] {
  return [...value.matchAll(/^-\s+\*\*(.+?):\*\*\s*(.+)$/gm)].map((match) => ({
    title: cleanInlineMarkdown(match[1]),
    detail: cleanInlineMarkdown(match[2]),
  }));
}

function parseWorkbook(value: string): Mat02WorkbookCard[] {
  return [...value.matchAll(/^\d+\.\s+\*\*S:\*\*\s*(.*?)\s+\*\*C:\*\*\s*(.*?)\s*$/gm)].map(
    (match) => ({
      question: cleanInlineMarkdown(match[1]),
      answer: cleanInlineMarkdown(match[2]),
    }),
  );
}

function parseResources(value: string): Mat02ResourceGroup[] {
  const headings = [...value.matchAll(/^###\s+(.+)$/gm)];

  return headings.map((heading, index) => {
    const bodyStart = (heading.index ?? 0) + heading[0].length;
    const bodyEnd = headings[index + 1]?.index ?? value.length;
    return {
      title: cleanInlineMarkdown(heading[1]),
      items: parseBullets(value.slice(bodyStart, bodyEnd)),
    };
  });
}

export function parseMat02Content(markdown: string): Mat02Content {
  const rawNoteSection = getSection(markdown, "Ham Not");
  const rawNotes = parseBullets(rawNoteSection);
  const studySections = parseStudySections(getSection(markdown, "Çalışma Notu"));
  const workbook = parseWorkbook(getSection(markdown, "Workbook Kartları"));
  const confusions = parseNamedNotes(getSection(markdown, "Karıştırılan Bilgiler"));
  const cautions = parseBullets(getSection(markdown, "Dikkat Edilecek Noktalar"));
  const resources = parseResources(getSection(markdown, "Kullanılacak Kaynaklar"));
  const editorChecklist = [...getSection(markdown, "Editör Kontrol Listesi").matchAll(/^\s*-\s+\[[ xX]\]\s+(.+)$/gm)]
    .map((match) => cleanInlineMarkdown(match[1]));

  const requiredCounts = [
    ["ham not", rawNotes.length, 12],
    ["çalışma notu", studySections.length, 4],
    ["workbook kartı", workbook.length, 10],
    ["karıştırılan bilgi", confusions.length, 4],
    ["dikkat noktası", cautions.length, 4],
    ["kaynak grubu", resources.length, 4],
    ["editör kontrol maddesi", editorChecklist.length, 5],
  ] as const;

  requiredCounts.forEach(([label, actual, expected]) => {
    if (actual !== expected) {
      throw new Error(`MAT-02 ${label} sayısı ${expected} olmalı; bulunan: ${actual}`);
    }
  });

  const trendLines = getSection(markdown, "Son 10+ Yıl Soru Eğilimi")
    .split(/\r?\n/)
    .filter(Boolean);

  return {
    id: getPlainSectionValue(markdown, "Konu Kimliği"),
    mainTopic: getPlainSectionValue(markdown, "Ana Konu"),
    subtopics: parseBullets(getSection(markdown, "Alt Konular")),
    objectives: parseBullets(getSection(markdown, "Öğrenme Hedefleri")),
    prerequisites: parseBullets(getSection(markdown, "Ön Koşullar")),
    nextTopics: parseBullets(getSection(markdown, "Sonraki Konular")),
    importance: getPlainSectionValue(markdown, "KPSS Önemi"),
    trend: cleanInlineMarkdown(trendLines[0] ?? ""),
    trendNote: cleanInlineMarkdown(trendLines.slice(1).join(" ").replace(/^>\s*/, "").replace(/^Not:\s*/, "")),
    resources,
    rawNoteIntro: cleanInlineMarkdown(rawNoteSection.split(/\r?\n/)[0] ?? ""),
    rawNotes,
    studySections,
    summary: parseParagraphs(getSection(markdown, "Konu Özeti")),
    workbook,
    confusions,
    cautions,
    editorChecklist,
  };
}
