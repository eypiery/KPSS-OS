import type { Trk01Content } from "@/app/(app)/notlar/lesson/trk01-data";

export type MeaningCategory = "gercek" | "yan" | "mecaz" | "terim";

export interface ContextShiftWord {
  id: string;
  word: string;
  rootMeaning: string;
  examples: {
    category: MeaningCategory;
    categoryLabel: string;
    sentence: string;
    highlightedPart: string;
    nuance: string;
    bondStatus: "core" | "connected" | "severed" | "domain";
    explanation: string;
  }[];
}

export interface KopmaTestCase {
  id: string;
  phrase: string;
  word: string;
  type: "yan" | "mecaz";
  typeLabel: string;
  testQuestion: string;
  bondDetail: string;
  isBondIntact: boolean;
  reason: string;
  badge: string;
}

export interface SensoryWord {
  word: string;
  type: "somut" | "soyut";
  senses: ("gorme" | "isitme" | "dokunma" | "tatma" | "koklama")[];
  abstractExplanation?: string;
  transferExample?: {
    concrete: string;
    abstract: string;
    explanation: string;
  };
}

export interface SesteshTrap {
  id: string;
  plain: string;
  plainMeaning: string;
  withHat: string;
  withHatMeaning: string;
  reason: string;
  trapAlert: string;
}

export interface IdiomProverbItem {
  id: string;
  text: string;
  type: "deyim" | "atasozu";
  meaning: string;
  givesJudgment: boolean;
  givesAdvice: boolean;
  isSituation: boolean;
  explanation: string;
}

export interface WordGroupItem {
  id: string;
  term: string;
  equivalent: string;
  category: "dolaylama" | "guzel-adlandirma" | "ikileme";
  categoryLabel: string;
  exampleSentence: string;
  nuance: string;
  examTip?: string;
}

export interface ExamTrapItem {
  id: string;
  misconception: string;
  trapContext: string;
  solutionReflex: string;
  osymExample: string;
  correctAnswerRule: string;
}

export interface Trk01ExperienceProps {
  content: Trk01Content;
  subjectHref: string;
  subjectLabel: string;
  next: { href: string; title: string } | null;
}
