package dev.kpssos.platform.learning.domain.mapping;

/** W7-D2 — the re-key class of one legacy row (WAVE7_EXECUTION_BRIEF §4 W7-D2 {@code TopicRekeyPlanner}). */
public enum RekeyClass {
  /** The topic maps to one concept that no other topic maps to. */
  REKEY_1_1,
  /** The topic maps to n &gt; 1 concepts: the row is replicated to each. */
  SPLIT_1_N,
  /** The topic maps to one concept whose mapping fan-in has more than one topic: the row joins a contributor list. */
  MERGE_N_1,
  /** The topic is {@code needs_concept} in the mapping (pure-policy coverage: no READY mapping produces it, T9). */
  BLOCKED_NEEDS_CONCEPT,
  /** The topic reference (or the wrong answer behind a {@code yanlis} item) does not resolve to a mapped topic. */
  QUARANTINE_UNKNOWN_REF,
  /** An SR item that names no topic by construction: a {@code konu} item with a NULL topic or an unknown ref type. */
  QUARANTINE_INVALID_SR_ITEM
}
