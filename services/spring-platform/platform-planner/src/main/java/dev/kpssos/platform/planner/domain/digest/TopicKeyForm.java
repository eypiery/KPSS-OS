package dev.kpssos.platform.planner.domain.digest;

import dev.kpssos.platform.planner.port.TextDigest;

/**
 * W8-D — the T2 / T19 form of a raw {@code tasks.topic_key}: SQL NULL -> both {@code null}; at most 128 Unicode code
 * points (PostgreSQL {@code char_length}) -> the raw key inline; longer -> {@code topicKey = null} plus the
 * {@link TextDigest} of the raw key (TS {@code plannerTopicKeyForm}). Immutable.
 */
public record TopicKeyForm(String topicKey, TextDigest topicKeyOversize) {

  public TopicKeyForm {
    if (topicKey != null && topicKeyOversize != null) {
      throw new IllegalArgumentException("topicKey and topicKeyOversize are mutually exclusive");
    }
  }

  /** The form of a raw (nullable) topic key. */
  public static TopicKeyForm of(String raw) {
    if (raw == null) {
      return new TopicKeyForm(null, null);
    }
    if (PlannerRowDigest.codePointLength(raw) <= PlannerRowDigest.TOPIC_KEY_MAX_LENGTH) {
      return new TopicKeyForm(raw, null);
    }
    return new TopicKeyForm(null, PlannerRowDigest.textDigest(raw));
  }
}
