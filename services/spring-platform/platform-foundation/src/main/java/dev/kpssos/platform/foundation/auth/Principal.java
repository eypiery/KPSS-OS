package dev.kpssos.platform.foundation.auth;

/**
 * The §SEC9 Principal model. Every operational context resolves to exactly one strongly
 * typed principal. This foundation skeleton implements the two the roadmap requires now —
 * {@link UserPrincipal} (a verified end user) and {@link ServicePrincipal} (an
 * authenticated workload) — plus {@link SystemPrincipal} for internal mechanisms.
 * {@code StaffPrincipal} / {@code DelegatedPrincipal} are later stages (M9.5 Stage 3+).
 *
 * <p>Invariants: a principal NEVER carries a credential value; a plain unverified
 * {@code userId} NEVER becomes a principal (§SEC12).
 */
public sealed interface Principal permits UserPrincipal, ServicePrincipal, SystemPrincipal {

  enum Kind {
    USER,
    SERVICE,
    SYSTEM
  }

  Kind kind();

  /** A stable, non-secret identifier for this principal, safe for a log/span attribute. */
  String reference();
}
