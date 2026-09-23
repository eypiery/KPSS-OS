package dev.kpssos.platform.account;

import java.time.Instant;
import java.util.UUID;

/**
 * A row of {@code account_lifecycle.staff_allowlist_entry} — one canonical JWT {@code sub}
 * UUID, its current allow-list standing, and the CAS version guarding it. No email, no display
 * name, no role claim, no provider-local surrogate: {@code userId} is the only identity this
 * type carries.
 */
public record StaffAllowlistEntry(
    UUID userId,
    StaffAllowlistStanding standing,
    long statusVersion,
    Instant createdAt,
    Instant updatedAt) {}
