package dev.kpssos.platform.learning.domain.sr;

/**
 * W7-D2 — a versioned, pluggable SR merge policy (WAVE7_EXECUTION_BRIEF §2 T11; §M20.2 requirements: exactly one
 * resulting state per {@code (user, concept)}, deterministic, every contributor recorded with its raw {@code ref_type},
 * one audit per merged concept). A later domain-owner choice is a new policy id, never an edit of an existing policy.
 *
 * <p>Implementations are pure: no store, clock or randomness; the same input in any order yields an equal result.
 */
public interface SrMergePolicy {

  /** The stable policy id recorded as {@code global_sr_state.merge_policy_id} and on every audit. */
  String policyId();

  SrMergeResult merge(SrMergeInput input);
}
