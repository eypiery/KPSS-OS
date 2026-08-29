/**
 * TRK-03 Paragraf — Typed Content Parser & Data Contract
 *
 * Source of Truth: docs/content/turkce/TRK-03-paragraf.md
 */

export interface Trk03WorkbookCard {
  question: string;
  answer: string;
}

export interface Trk03Confusion {
  title: string;
  content: string;
}

export interface Trk03Caution {
  text: string;
}

export interface Trk03StructureKey {
  type: string;
  key: string;
}

export interface Trk03Content {
  id: string;
  mainTopic: string;
  subtopics: string[];
  learningGoals: string[];
  prerequisites: string[];
  nextTopics: string[];
  importance: string;
  questionTrend: string;
  rawNotes: string[];
  structureKeys: Trk03StructureKey[];
  summaryParagraphs: string[];
  workbook: Trk03WorkbookCard[];
  confusions: Trk03Confusion[];
  cautions: Trk03Caution[];
}

export const TRK03_NOTES_SLUG = "TRK-03-paragraf";

export function parseTrk03Content(markdown: string): Trk03Content {
  const lines = markdown.split("\n");

  const subtopics: string[] = [];
  const learningGoals: string[] = [];
  const rawNotes: string[] = [];
  const structureKeys: Trk03StructureKey[] = [];
  const summaryParagraphs: string[] = [];
  const workbook: Trk03WorkbookCard[] = [];
  const confusions: Trk03Confusion[] = [];
  const cautions: Trk03Caution[] = [];

  let currentSection = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (line.startsWith("## ")) {
      currentSection = line.replace("## ", "").trim();
      continue;
    }

    if (!line) continue;

    if (currentSection === "Alt Konular" && line.startsWith("- ")) {
      subtopics.push(line.replace("- ", "").trim());
    } else if (currentSection === "Öğrenme Hedefleri" && line.startsWith("- ")) {
      learningGoals.push(line.replace("- ", "").trim());
    } else if (currentSection === "Ham Not" && line.startsWith("- ")) {
      rawNotes.push(line.replace("- ", "").trim());
    } else if (currentSection === "Çalışma Notu") {
      if (line.startsWith("|") && !line.includes("Tip") && !line.includes("---")) {
        const parts = line.split("|").map((p) => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          structureKeys.push({
            type: parts[0],
            key: parts[1],
          });
        }
      }
    } else if (currentSection === "Konu Özeti") {
      if (!line.startsWith("#")) {
        summaryParagraphs.push(line);
      }
    } else if (currentSection === "Workbook Kartları") {
      const match = line.match(/\d+\.\s+\*\*S:\*\*\s*(.+?)\s*\*\*C:\*\*\s*(.+)/);
      if (match) {
        workbook.push({
          question: match[1].trim(),
          answer: match[2].trim(),
        });
      }
    } else if (currentSection === "Karıştırılan Bilgiler" && line.startsWith("- ")) {
      const raw = line.replace("- ", "").trim();
      const splitIdx = raw.indexOf(":");
      if (splitIdx !== -1) {
        confusions.push({
          title: raw.slice(0, splitIdx).replace(/\*\*/g, "").trim(),
          content: raw.slice(splitIdx + 1).trim(),
        });
      }
    } else if (currentSection === "Dikkat Edilecek Noktalar" && line.startsWith("- ")) {
      cautions.push({
        text: line.replace("- ", "").trim(),
      });
    }
  }

  return {
    id: "TRK-03",
    mainTopic: "Paragraf",
    subtopics,
    learningGoals,
    prerequisites: ["TRK-02 Cümlede Anlam"],
    nextTopics: ["TRK-04 Sözel Mantık"],
    importance: "Yüksek",
    questionTrend: "Testin yaklaşık yarısı (~14-15 soru)",
    rawNotes,
    structureKeys,
    summaryParagraphs,
    workbook,
    confusions,
    cautions,
  };
}
