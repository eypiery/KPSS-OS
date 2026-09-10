package dev.kpssos.platform.account.init;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Validates enough of an authorized identity enumeration's structure BEFORE any irreversible
 * baseline effect that a malformed source cannot partially initialize accounts and then fail
 * on a contradiction that was detectable first (MIGRATION_ROADMAP §M12.2).
 *
 * <p>It performs ONE bounded full traversal via the opaque cursor and enforces, fail-closed:
 * a positive requested page size within the configured ceiling; a provider page no larger
 * than requested (no truncation); an opaque cursor within its UTF-8 byte guard; a strictly
 * progressing, non-cycling cursor; a bounded page count and a bounded population; a canonical
 * UUID subject; a supported lifecycle classification; and — the traversal-order-independent
 * check — no subject classified two different ways.
 *
 * <p>The output {@link ValidatedEnumeration} carries the deduped, sorted identities and a
 * provider-neutral digest of that view for restart binding.
 */
public final class EnumerationValidator {

  /** Strict canonical UUID form — {@link UUID#fromString} alone is lenient ("1-2-3-4-5"). */
  private static final Pattern CANONICAL_UUID =
      Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

  private final EnumerationBounds bounds;

  public EnumerationValidator(EnumerationBounds bounds) {
    this.bounds = bounds;
  }

  /** How a subject classified two different ways in one enumeration run is handled. */
  public enum ContradictionPolicy {
    /** The batch runner: any contradiction fails closed before mutation. */
    FAIL_CLOSED,
    /** Reconciliation: contradictions are reported, not thrown; contradictory subjects are dropped. */
    REPORT
  }

  public ValidatedEnumeration validate(
      AuthorizedIdentityEnumeration source, int pageSize, ContradictionPolicy contradictionPolicy) {
    if (pageSize < 1) {
      throw new EnumerationValidationException(
          EnumerationValidationException.Kind.PAGE_SIZE_INVALID,
          "the requested enumeration page size must be positive");
    }
    if (pageSize > bounds.maxRequestedPageSize()) {
      throw new EnumerationValidationException(
          EnumerationValidationException.Kind.PAGE_SIZE_INVALID,
          "the requested enumeration page size exceeds the configured ceiling");
    }

    Map<UUID, EnumeratedClassification> classified = new LinkedHashMap<>();
    Set<UUID> contradictory = new LinkedHashSet<>();
    Set<String> requestedCursors = new HashSet<>();

    String cursor = null;
    int pages = 0;
    while (true) {
      if (++pages > bounds.maxPages()) {
        throw new EnumerationValidationException(
            EnumerationValidationException.Kind.TRAVERSAL_BOUND_EXCEEDED,
            "the enumeration exceeded the maximum bounded page traversal");
      }
      if (cursor != null) {
        if (cursor.getBytes(StandardCharsets.UTF_8).length > bounds.maxCursorBytes()) {
          throw new EnumerationValidationException(
              EnumerationValidationException.Kind.CURSOR_MALFORMED,
              "an enumeration cursor exceeded its byte guard");
        }
        if (!requestedCursors.add(cursor)) {
          throw new EnumerationValidationException(
              EnumerationValidationException.Kind.CURSOR_CYCLE, "the enumeration cursor cycled");
        }
      }

      EnumerationPage page = source.fetch(cursor, pageSize);
      if (page == null) {
        throw new EnumerationValidationException(
            EnumerationValidationException.Kind.PAGE_OVERSIZED, "the enumeration returned no page");
      }
      if (page.records().size() > pageSize) {
        throw new EnumerationValidationException(
            EnumerationValidationException.Kind.PAGE_OVERSIZED,
            "the enumeration returned more identities than the requested page size");
      }

      for (EnumerationRecord record : page.records()) {
        UUID subject = parseSubject(record.subject());
        EnumeratedClassification classification = EnumeratedClassification.fromWire(record.classification());
        EnumeratedClassification existing = classified.putIfAbsent(subject, classification);
        if (existing != null && existing != classification) {
          contradictory.add(subject);
          if (contradictionPolicy == ContradictionPolicy.FAIL_CLOSED) {
            throw new EnumerationValidationException(
                EnumerationValidationException.Kind.CONTRADICTORY_CLASSIFICATION,
                "the enumeration classified one subject in two different ways");
          }
        }
        if (classified.size() > bounds.maxIdentities()) {
          throw new EnumerationValidationException(
              EnumerationValidationException.Kind.POPULATION_BOUND_EXCEEDED,
              "the enumeration population exceeded the bounded in-memory limit");
        }
      }

      String next = page.nextCursor();
      if (next == null) {
        break;
      }
      if (next.equals(cursor)) {
        throw new EnumerationValidationException(
            EnumerationValidationException.Kind.CURSOR_NOT_PROGRESSING,
            "the enumeration cursor did not progress");
      }
      cursor = next;
    }

    List<EnumeratedIdentity> identities = new ArrayList<>(classified.size());
    for (Map.Entry<UUID, EnumeratedClassification> entry : classified.entrySet()) {
      if (contradictory.contains(entry.getKey())) {
        continue; // REPORT mode — unresolvable, dropped from the applied set
      }
      identities.add(new EnumeratedIdentity(entry.getKey(), entry.getValue()));
    }
    identities.sort((a, b) -> a.subject().toString().compareTo(b.subject().toString()));

    long eligible = identities.stream().filter(i -> i.classification().eligibleForActiveBootstrap()).count();
    return new ValidatedEnumeration(
        identities,
        digest(identities),
        identities.size(),
        eligible,
        identities.size() - eligible,
        List.copyOf(contradictory));
  }

  private static UUID parseSubject(String raw) {
    if (raw == null || !CANONICAL_UUID.matcher(raw.strip()).matches()) {
      throw new EnumerationValidationException(
          EnumerationValidationException.Kind.IDENTITY_MALFORMED,
          "the enumeration reported a subject that is not a canonical UUID");
    }
    try {
      return UUID.fromString(raw.strip().toLowerCase());
    } catch (IllegalArgumentException malformed) {
      throw new EnumerationValidationException(
          EnumerationValidationException.Kind.IDENTITY_MALFORMED,
          "the enumeration reported a subject that is not a canonical UUID");
    }
  }

  /** SHA-256 over the deduped, sorted {@code (subject \n classification \n)} sequence, hex-encoded. */
  private static String digest(List<EnumeratedIdentity> ordered) {
    try {
      MessageDigest sha = MessageDigest.getInstance("SHA-256");
      for (EnumeratedIdentity identity : ordered) {
        sha.update(identity.subject().toString().getBytes(StandardCharsets.UTF_8));
        sha.update((byte) '\n');
        sha.update(identity.classification().name().getBytes(StandardCharsets.UTF_8));
        sha.update((byte) '\n');
      }
      return HexFormat.of().formatHex(sha.digest());
    } catch (NoSuchAlgorithmException impossible) {
      throw new IllegalStateException("SHA-256 unavailable", impossible);
    }
  }
}
