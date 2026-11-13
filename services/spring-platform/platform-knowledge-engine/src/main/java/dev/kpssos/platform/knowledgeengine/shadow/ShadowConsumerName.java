package dev.kpssos.platform.knowledgeengine.shadow;

import java.util.Locale;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * A bounded, deterministic identity of a Knowledge Engine shadow consumer (the {@code (consumer_name, event_id)}
 * receipt key and the {@code (consumer_name, stream_key)} apply cursor key of V018). Always a bound query parameter;
 * the V018 columns carry the same {@code CHECK}.
 *
 * <p>Grammar: {@code ^[a-z0-9][a-z0-9._-]*$}, 3..64 chars, lower-case only. Exactly ONE consumer may write a given
 * mirror: {@link #KNOWLEDGE_ENGINE_SHADOW} is the canonical one, and it is the one whose apply cursor the concept
 * usability readiness follows (brief §7 W3-8).
 */
public final class ShadowConsumerName {

  private static final Pattern GRAMMAR = Pattern.compile("^[a-z0-9][a-z0-9._-]*$");

  /** The canonical W5-H Knowledge Engine shadow consumer. */
  public static final ShadowConsumerName KNOWLEDGE_ENGINE_SHADOW = new ShadowConsumerName("knowledge-engine-shadow");

  private final String value;

  public ShadowConsumerName(String value) {
    String trimmed = value == null ? "" : value.strip();
    if (trimmed.length() < 3
        || trimmed.length() > 64
        || !GRAMMAR.matcher(trimmed).matches()
        || !trimmed.equals(trimmed.toLowerCase(Locale.ROOT))) {
      throw new IllegalArgumentException("a shadow consumer name must be 3..64 chars matching ^[a-z0-9][a-z0-9._-]*$");
    }
    this.value = trimmed;
  }

  public String value() {
    return value;
  }

  @Override
  public boolean equals(Object o) {
    return o instanceof ShadowConsumerName other && other.value.equals(value);
  }

  @Override
  public int hashCode() {
    return Objects.hash(value);
  }

  @Override
  public String toString() {
    return value;
  }
}
