package dev.kpssos.platform.account.shadow;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * A bounded, deterministic consumer identity for the Account Lifecycle registration shadow
 * (MIGRATION_ROADMAP §M9.3 — {@code (consumer_name, event_id)} receipt key). Never a metric
 * label; always a bound query parameter. The DB column carries the same {@code CHECK} (V006).
 *
 * <p>Grammar: {@code ^[a-z0-9][a-z0-9._-]*$}, 3..64 chars, lower-case only.
 */
public final class ShadowConsumerName {

  private static final Pattern GRAMMAR = Pattern.compile("^[a-z0-9][a-z0-9._-]*$");

  /** The one canonical W2-D registration shadow consumer. */
  public static final ShadowConsumerName REGISTRATION_SHADOW = new ShadowConsumerName("account-registration-shadow");

  private final String value;

  public ShadowConsumerName(String value) {
    String trimmed = value == null ? "" : value.strip();
    if (trimmed.length() < 3
        || trimmed.length() > 64
        || !GRAMMAR.matcher(trimmed).matches()
        || !trimmed.equals(trimmed.toLowerCase(Locale.ROOT))) {
      throw new IllegalArgumentException(
          "a shadow consumer name must be 3..64 chars matching ^[a-z0-9][a-z0-9._-]*$");
    }
    this.value = trimmed;
  }

  public String value() {
    return value;
  }

  @Override
  public String toString() {
    return value;
  }
}
