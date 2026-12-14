package dev.kpssos.platform.assessment.pinning;

/**
 * The closed list of {@code assessment.pin_incident.code} values the question-pinning consumer raises
 * (WAVE9_EXECUTION_BRIEF §2.1 T5, §4 W9-S). Every one of them halts the consumer: nothing of the failing event is pinned
 * and the cursor stays before its backbone transaction.
 */
public enum PinningIncidentCode {
  /** The process has no secure answer-key reader ({@code questionBankSecureDataSource} absent, decision T6). */
  SECURE_READER_UNAVAILABLE,
  /** The derived content hash is not the event's content hash. */
  CONTENT_HASH_MISMATCH,
  /** The derived question id, publish sequence or version id is not the event's. */
  IDENTITY_MISMATCH,
  /** The Question Bank does not know the published version (derive returned empty). */
  QUESTION_VERSION_NOT_FOUND,
  /** The Question Bank deriver refused the version (integrity failure or secure-plane error). */
  DERIVATION_FAILED,
  /** The backbone row is not a well-formed {@code question_bank.question_version.published} v1 envelope. */
  INVALID_EVENT,
  /** The version is already pinned under ANOTHER content hash (an immutable version can never change). */
  PINNED_HASH_CONFLICT,
  /** One backbone transaction holds more rows than one bounded page (fail closed, never split). */
  BACKBONE_TRANSACTION_TOO_LARGE
}
