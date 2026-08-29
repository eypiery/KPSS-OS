/**
 * TRK-04 Sözel Mantık — Typed Content Parser & Data Contract
 *
 * Source of Truth: docs/content/turkce/TRK-04-sozel-mantik.md
 */

export interface Trk04WorkbookCard {
  question: string;
  answer: string;
}

export interface Trk04Confusion {
  title: string;
  content: string;
}

export interface Trk04Caution {
  text: string;
}

export interface Trk04ProblemType {
  type: string;
  approach: string;
}

export interface Trk04Content {
  id: string;
  mainTopic: string;
  subtopics: string[];
  learningGoals: string[];
  prerequisites: string[];
  nextTopics: string[];
  importance: string;
  questionTrend: string;
  rawNotes: string[];
  problemTypes: Trk04ProblemType[];
  summaryParagraphs: string[];
  workbook: Trk04WorkbookCard[];
  confusions: Trk04Confusion[];
  cautions: Trk04Caution[];
}

export const TRK04_NOTES_SLUG = "TRK-04-sozel-mantik";

export function parseTrk04Content(markdown: string): Trk04Content {
  const lines = markdown.split("\n");

  const subtopics: string[] = [];
  const learningGoals: string[] = [];
  const rawNotes: string[] = [];
  const problemTypes: Trk04ProblemType[] = [];
  const summaryParagraphs: string[] = [];
  const workbook: Trk04WorkbookCard[] = [];
  const confusions: Trk04Confusion[] = [];
  const cautions: Trk04Caution[] = [];

  let currentSection = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (line.startsWith("## ")) {
      currentSection = line.replace("## ", "").trim();
      continue;
    }

    if (!line) continue;

    if (currentSection === "Alt Konular" && line.startsWith("- ")) {
      const sub = line.replace("- ", "").trim();
      if (sub !== "Yok") {
        subtopics.push(sub);
      }
    } else if (currentSection === "Öğrenme Hedefleri" && line.startsWith("- ")) {
      learningGoals.push(line.replace("- ", "").trim());
    } else if (currentSection === "Ham Not" && (line.startsWith("- ") || /^\d+\./.test(line))) {
      rawNotes.push(line.replace(/^-\s+|\d+\.\s+/, "").trim());
    } else if (currentSection === "Çalışma Notu") {
      if (line.startsWith("|") && !line.includes("Tip") && !line.includes("---")) {
        const parts = line.split("|").map((p) => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          problemTypes.push({
            type: parts[0],
            approach: parts[1],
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
    id: "TRK-04",
    mainTopic: "Sözel Mantık",
    subtopics,
    learningGoals,
    prerequisites: ["TRK-02 Cümlede Anlam"],
    nextTopics: ["TRK-05 Ses Bilgisi"],
    importance: "Yüksek",
    questionTrend: "~4 soru (1 kök metne bağlı 4 soru)",
    rawNotes,
    problemTypes,
    summaryParagraphs,
    workbook,
    confusions,
    cautions,
  };
}
