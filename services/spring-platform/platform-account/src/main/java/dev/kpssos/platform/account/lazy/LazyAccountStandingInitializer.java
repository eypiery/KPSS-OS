package dev.kpssos.platform.account.lazy;

import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.AccountStandingRepository;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Lazy initialization of an UNKNOWN {@code sub} (MIGRATION_ROADMAP §M12.2: "a missing user is
 * lazily initialized to {@code active} when the identity is confirmed"; Wave 2 gap S3).
 *
 * <ul>
 *   <li>a standing already exists → returned unchanged ({@link Disposition#EXISTING}); the port is
 *       not consulted and nothing is written — a {@code pending_deletion} / {@code terminated}
 *       tombstone is never touched;
 *   <li>no standing + {@link IdentityConfirmation#CONFIRMED} → the ACCEPTED W2-B primitive
 *       {@code bootstrap_active_standing} ({@code INSERT active@0 ... ON CONFLICT DO NOTHING}).
 *       A concurrent backfill / registration / lazy call for the same {@code sub} therefore
 *       still yields exactly one standing row and exactly one initial transition, and whatever
 *       standing won is returned ({@link Disposition#ESTABLISHED});
 *   <li>no standing + UNCONFIRMED / INDETERMINATE / a port failure / a {@code null} answer →
 *       denied with NO write ({@link Disposition#DENIED_UNCONFIRMED} /
 *       {@link Disposition#DENIED_INDETERMINATE}).
 * </ul>
 *
 * <p>It is not an authorization decision: an {@code active} result only says the account exists
 * and operates normally. <b>Composition-absent</b> — not a Spring bean; the existing
 * {@code MaterializationEligibilityQuery} is unchanged and still never creates a standing.
 */
public final class LazyAccountStandingInitializer {

  /** The bounded technical reason marker recorded on the initial transition row. */
  static final String REASON = "lazy-confirmed-identity";

  public enum Disposition {
    EXISTING,
    ESTABLISHED,
    DENIED_UNCONFIRMED,
    DENIED_INDETERMINATE
  }

  public record Resolution(Disposition disposition, Optional<AccountStanding> standing) {
    public Resolution {
      Objects.requireNonNull(disposition);
      standing = standing == null ? Optional.empty() : standing;
    }

    public boolean denied() {
      return disposition == Disposition.DENIED_UNCONFIRMED || disposition == Disposition.DENIED_INDETERMINATE;
    }
  }

  private final AccountStandingRepository repository;
  private final IdentityConfirmationPort identities;

  public LazyAccountStandingInitializer(AccountStandingRepository repository, IdentityConfirmationPort identities) {
    this.repository = Objects.requireNonNull(repository);
    this.identities = Objects.requireNonNull(identities);
  }

  public Resolution resolve(UUID subject) {
    if (subject == null || new UUID(0L, 0L).equals(subject)) {
      throw new IllegalArgumentException("a subject is required");
    }

    Optional<AccountStanding> existing = repository.findByUserId(subject).filter(s -> subject.equals(s.userId()));
    if (existing.isPresent()) {
      return new Resolution(Disposition.EXISTING, existing);
    }

    IdentityConfirmation answer;
    try {
      answer = identities.confirm(subject);
    } catch (RuntimeException portFailure) {
      answer = IdentityConfirmation.INDETERMINATE;
    }
    if (answer == IdentityConfirmation.UNCONFIRMED) {
      return new Resolution(Disposition.DENIED_UNCONFIRMED, Optional.empty());
    }
    if (answer != IdentityConfirmation.CONFIRMED) {
      return new Resolution(Disposition.DENIED_INDETERMINATE, Optional.empty());
    }

    AccountStanding established = repository.bootstrapActive(subject, REASON);
    if (!subject.equals(established.userId())) {
      throw new IllegalStateException("the bootstrap primitive answered for a different subject");
    }
    return new Resolution(Disposition.ESTABLISHED, Optional.of(established));
  }
}
