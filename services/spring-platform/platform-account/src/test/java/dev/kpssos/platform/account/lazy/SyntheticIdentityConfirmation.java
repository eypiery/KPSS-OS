package dev.kpssos.platform.account.lazy;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The deterministic SYNTHETIC {@link IdentityConfirmationPort} (test-only; there is no
 * provider adapter in {@code src/main}). Unknown subjects are {@link IdentityConfirmation#INDETERMINATE}
 * — the fail-closed default. Synthetic UUIDs only; never a real identity.
 */
public final class SyntheticIdentityConfirmation implements IdentityConfirmationPort {

  private final Map<UUID, IdentityConfirmation> answers = new ConcurrentHashMap<>();

  public SyntheticIdentityConfirmation with(UUID subject, IdentityConfirmation answer) {
    answers.put(subject, answer);
    return this;
  }

  @Override
  public IdentityConfirmation confirm(UUID subject) {
    return answers.getOrDefault(subject, IdentityConfirmation.INDETERMINATE);
  }
}
