package dev.kpssos.platform.account.init;

/**
 * Finite bounds on an enumeration traversal so it can never run unbounded, cycle forever, or
 * exhaust memory (MIGRATION_ROADMAP §J13 — {@code OFFSET} pagination is prohibited; traversal
 * is keyset / cursor and bounded).
 *
 * <p>{@code maxCursorBytes} is measured in UTF-8 bytes and is an <b>implementation-local
 * guard</b> against a hostile opaque cursor — it is NOT a claim about any future Supabase API
 * cursor-length guarantee.
 *
 * <p>{@code maxIdentities} bounds how large a validated enumeration view W2-C will hold in
 * memory for the local synthetic model; a population beyond it fails closed
 * ({@link EnumerationValidationException.Kind#POPULATION_BOUND_EXCEEDED}) rather than risking
 * an out-of-memory — the real Stage-3 execution against a hosted provider would stream, this
 * bounded pass is LOCAL architecture evidence.
 */
public record EnumerationBounds(
    int maxRequestedPageSize, int maxPages, int maxIdentities, int maxCursorBytes) {

  public EnumerationBounds {
    if (maxRequestedPageSize < 1
        || maxPages < 1
        || maxIdentities < 1
        || maxCursorBytes < 16) {
      throw new IllegalArgumentException("EnumerationBounds must be positive and sane");
    }
  }

  /** Generous-but-finite defaults for the local synthetic model. */
  public static EnumerationBounds defaults() {
    return new EnumerationBounds(1_000, 100_000, 1_000_000, 512);
  }

  /** A tiny bounds set for fast, deterministic tests. */
  public static EnumerationBounds small() {
    return new EnumerationBounds(100, 1_000, 10_000, 256);
  }
}
