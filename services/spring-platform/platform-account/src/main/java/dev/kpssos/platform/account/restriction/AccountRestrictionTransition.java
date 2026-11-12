package dev.kpssos.platform.account.restriction;

import dev.kpssos.contracts.generated.AccountRestriction;
import dev.kpssos.contracts.generated.AccountRestrictionChange;
import java.time.Instant;
import java.util.UUID;

/**
 * One immutable audited restriction change ({@code account_lifecycle.account_restriction_transition}, V014): which
 * restriction, set or cleared, at which per-account status version, by which staff principal
 * ({@code actorReference = "staff:<sub>"}) and with which bounded technical reason marker.
 */
public record AccountRestrictionTransition(
    UUID transitionId,
    UUID userId,
    AccountRestriction restriction,
    AccountRestrictionChange change,
    long statusVersion,
    String actorReference,
    String reason,
    Instant occurredAt) {}
