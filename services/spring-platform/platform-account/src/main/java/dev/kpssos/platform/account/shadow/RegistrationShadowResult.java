package dev.kpssos.platform.account.shadow;

import java.util.Map;

/**
 * The result of one {@link RegistrationShadowConsumer#drainOnce} pass.
 *
 * <p>{@code examined = consumed + duplicates(subset of consumed outcomes) + rejected + failed}
 * is not an identity — {@code consumed} counts messages whose {@code consume_account_registration}
 * call committed (any of the three outcomes); {@code failed} counts a handler/DB failure that
 * rolled back and halted the batch before the message.
 */
public record RegistrationShadowResult(
    int examined,
    int consumed,
    int duplicates,
    int bootstrapCreated,
    int bootstrapExisting,
    int rejected,
    int failed,
    boolean haltedOnFailure,
    Map<RegistrationEventRejection.Reason, Integer> rejectionsByReason,
    BackboneCursor cursor) {

  public RegistrationShadowResult {
    rejectionsByReason = Map.copyOf(rejectionsByReason);
  }
}
