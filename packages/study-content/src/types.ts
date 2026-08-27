/**
 * @fileoverview Pure domain types for KPSS-OS Study Content.
 * Zero React/JSX, Next.js, or DB dependencies.
 */

export type AnswerShape = "metin" | "sayi" | "yil" | "tarih";

export type ItemExplanation =
  | { kind: "kural"; text: string }
  | { kind: "hata"; text: string };

export type PlayableSection = {
  step: number;
  title: string;
  rule: string;
  challenge: { question: string; answer: string } | null;
  whyWrong: string | null;
};

export type PlayableLesson = {
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sections: PlayableSection[];
};

export type ItemCandidate = {
  id: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  correct: string;
  distractors: string[];
  shape: AnswerShape;
  explanation: ItemExplanation;
};

export type GameScope =
  | { mode: "karisik" }
  | { mode: "ders"; subjectSlug: string }
  | { mode: "konu"; subjectSlug: string; topicSlug: string };

export interface CanonicalGameItem {
  id: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  shape: AnswerShape;
  explanation: ItemExplanation;
  timeLimitMs: number;
  href: string;
}

export interface CanonicalRunBlueprint {
  runId: string;
  scope: GameScope;
  scopeLabel: string;
  items: CanonicalGameItem[];
}

export interface CatalogTopic {
  slug: string;
  title: string;
  itemCount: number;
}

export interface CatalogSubject {
  slug: string;
  label: string;
  itemCount: number;
  topics: CatalogTopic[];
}

export interface ContentCatalog {
  totalItems: number;
  totalTopics: number;
  subjects: CatalogSubject[];
}
