package dev.kpssos.platform.account.init;

import java.util.List;
import java.util.UUID;

/**
 * The result of a bounded, structurally-checked full traversal of an
 * {@link AuthorizedIdentityEnumeration} ({@link EnumerationValidator}).
 *
 * <p>{@code identities} is deduped and sorted by canonical subject string — a stable total
 * order that a restart re-derives identically, so the batch runner can resume from an ordinal
 * index into it.
 *
 * <p>{@code sourceViewToken} is a provider-neutral SHA-256 digest over the deduped, ordered
 * {@code (subject, classification)} sequence. Same population + same classifications ⇒ same
 * token regardless of page boundaries or traversal order; a changed population ⇒ a different
 * token, which a resume rejects fail-closed. It is LOCAL architecture evidence of source-view
 * stability, NOT a claim about real Supabase snapshot semantics. Never logged raw, never a
 * metric label.
 *
 * <p>{@code contradictorySubjects} is empty when validation ran fail-closed and passed; when
 * validation ran in report mode (reconciliation) it lists subjects the enumeration classified
 * inconsistently — those subjects are excluded from {@code identities}.
 */
public record ValidatedEnumeration(
    List<EnumeratedIdentity> identities,
    String sourceViewToken,
    long totalCount,
    long eligibleCount,
    long excludedCount,
    List<UUID> contradictorySubjects) {

  public ValidatedEnumeration {
    identities = List.copyOf(identities);
    contradictorySubjects = List.copyOf(contradictorySubjects);
  }

  public boolean hasContradictions() {
    return !contradictorySubjects.isEmpty();
  }
}
