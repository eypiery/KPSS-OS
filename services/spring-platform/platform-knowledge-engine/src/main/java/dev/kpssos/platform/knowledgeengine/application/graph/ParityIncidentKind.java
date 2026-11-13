package dev.kpssos.platform.knowledgeengine.application.graph;

/**
 * Why a Core-accepted op could not be reproduced by the Spring shadow apply (WAVE5_KE_QB_PLAN §2.3: "a Spring denial
 * of a Core-accepted op is itself a parity incident"; a mismatch halts the consumer). Every kind rolls the apply back:
 * nothing of the op is kept in the Spring mirror.
 */
public enum ParityIncidentKind {
  /** The fact is not the closed envelope / payload shape, or an op-specific input or generated value is missing. */
  INVALID_FACT,
  /** The actor holds no grant for the role Core authorized the op with, or that role may not run the op. */
  AUTHORIZATION_DENIED,
  /** The Spring mirror is not in the CAS-observed prior state the fact records (the mirror diverged from Core). */
  STALE_PRIOR_STATE,
  /** A Core domain rule evaluated over the Spring mirror rejects what Core accepted (or decides differently). */
  DOMAIN_RULE_DIVERGENCE,
  /** A Spring write was refused by the database (constraint, trigger, privilege). */
  APPLY_REJECTED,
  /** A Spring post-state row hash differs from the fact's {@code effects[].postStateHash}, or the touched row sets differ. */
  EFFECT_MISMATCH,
  /** The published body Spring builds does not hash to {@code publication.bodyHash}, or one side published and the other did not. */
  PUBLICATION_MISMATCH,
  /**
   * Any other {@link RuntimeException} the apply raised (a defect, an unexpected driver / transaction failure): the
   * dispatcher's final catch (brief §7 W4-3, closed in W5-G2) — the apply is rolled back and the fact is reported, never
   * dropped and never thrown at the consumer.
   */
  UNEXPECTED_FAILURE
}
