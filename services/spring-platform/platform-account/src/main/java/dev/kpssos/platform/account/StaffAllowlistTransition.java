package dev.kpssos.platform.account;

import java.time.Instant;
import java.util.UUID;

/**
 * One append-only row of {@code account_lifecycle.staff_allowlist_transition} — DOMAIN HISTORY
 * only (who/what/when at the aggregate level). This is <b>not</b> the Security Audit source of
 * truth; the transactional outbox row committed atomically alongside it is (see
 * {@link StaffAllowlistRepository#grant} / {@link StaffAllowlistRepository#revoke}).
 */
public record StaffAllowlistTransition(
    UUID transitionId,
    UUID userId,
    StaffAllowlistStanding previousStanding,
    StaffAllowlistStanding newStanding,
    long statusVersion,
    String actorReference,
    String reason,
    Instant occurredAt) {}
