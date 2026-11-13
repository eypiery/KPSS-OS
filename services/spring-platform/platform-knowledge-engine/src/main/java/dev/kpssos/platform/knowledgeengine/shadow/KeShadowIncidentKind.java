package dev.kpssos.platform.knowledgeengine.shadow;

import dev.kpssos.platform.knowledgeengine.application.graph.ParityIncidentKind;

/**
 * Every kind a persisted {@code knowledge_engine.parity_incident} row may carry (the V018 {@code CHECK} lists exactly
 * these names): each apply incident kind of {@link ParityIncidentKind} — {@code UNEXPECTED_FAILURE} included (brief §7
 * W5-1) — under the same name, plus the two stream breaches only the consumer can detect. Every kind halts the stream.
 */
public enum KeShadowIncidentKind {
  INVALID_FACT,
  AUTHORIZATION_DENIED,
  STALE_PRIOR_STATE,
  DOMAIN_RULE_DIVERGENCE,
  APPLY_REJECTED,
  EFFECT_MISMATCH,
  PUBLICATION_MISMATCH,
  UNEXPECTED_FAILURE,
  /** A fact arrived whose sequence is above {@code applied_sequence + 1} (strict gapless global stream). */
  SEQUENCE_GAP,
  /**
   * A second, different fact claims an already-applied sequence or event id (a different payload digest under a
   * receipted event id, or a different event id under a receipted sequence).
   */
  REPLAY_CONFLICT;

  /** The persisted kind of an apply incident (same name). */
  public static KeShadowIncidentKind of(ParityIncidentKind kind) {
    return valueOf(kind.name());
  }
}
