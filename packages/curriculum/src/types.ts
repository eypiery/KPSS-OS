/**
 * @fileoverview Canonical curriculum identity types.
 *
 * Cross-service curriculum identity is a stable STRING KEY, never a database UUID.
 * A subject is identified by `subjectKey` ("turkce"); a topic is identified by the
 * composite `(subjectKey, topicKey)` ("turkce" + "sozcukte-anlam").
 */

export type SubjectCategory = "gy" | "gk";

export interface CanonicalSubject {
  /** Stable cross-service identity, e.g. "turkce". */
  key: string;
  /** Display name as authored, e.g. "Türkçe". */
  name: string;
  category: SubjectCategory;
  examQuestionCount: number;
  color: string;
  sortOrder: number;
}

export interface CanonicalTopic {
  /** Owning subject's stable key. */
  subjectKey: string;
  /** Stable topic identity, unique within its subject, e.g. "sozcukte-anlam". */
  key: string;
  /** Display name as authored, e.g. "Sözcükte Anlam". */
  name: string;
  sortOrder: number;
}
