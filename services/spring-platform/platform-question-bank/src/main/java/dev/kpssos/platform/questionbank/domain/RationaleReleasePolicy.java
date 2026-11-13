package dev.kpssos.platform.questionbank.domain;

/**
 * When a rationale may reach a learner — exactly the V017 {@code chk_question_version_release_policy}
 * list. Decision T7: only {@link #ALWAYS} releases it with the question ({@code
 * question_version.released_rationale}); otherwise it is published only into {@code
 * question_version_secret.unreleased_rationale}.
 */
public enum RationaleReleasePolicy {
  ALWAYS,
  AFTER_ANSWER,
  NEVER;

  public String wire() {
    return name();
  }

  public static RationaleReleasePolicy fromWire(String value) {
    for (RationaleReleasePolicy p : values()) {
      if (p.name().equals(value)) return p;
    }
    throw new IllegalArgumentException("not a rationale release policy");
  }
}
