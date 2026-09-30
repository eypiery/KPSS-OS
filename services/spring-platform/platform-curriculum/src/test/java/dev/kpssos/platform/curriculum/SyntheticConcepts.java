package dev.kpssos.platform.curriculum;

import java.util.UUID;

/**
 * OBVIOUSLY-SYNTHETIC identifiers for W3-E tests. Every value shares the prefix {@code
 * 00000000-0000-4000-8000-0000000} followed by a kind letter — {@code a} version, {@code b} topic,
 * {@code c} concept, {@code d} actor — so no test value can be mistaken for a real Knowledge Engine
 * Concept id or a real user id. They live in {@code src/test} ONLY; {@code
 * TopicConceptMappingSourceTest} scans the sources and fails on any other UUID literal here.
 *
 * <p>NEVER a real Concept id: real ids exist only in a live database and are NOT_PROVEN here.
 */
final class SyntheticConcepts {

  static final String SYNTHETIC_PREFIX = "00000000-0000-4000-8000-0000000";

  private SyntheticConcepts() {}

  private static UUID id(char kind, int n) {
    if (n < 0 || n > 0xffff) throw new IllegalArgumentException("n out of range");
    return UUID.fromString(String.format("%s%c%04x", SYNTHETIC_PREFIX, kind, n));
  }

  static UUID version(int n) {
    return id('a', n);
  }

  static UUID topic(int n) {
    return id('b', n);
  }

  static UUID concept(int n) {
    return id('c', n);
  }

  static ConceptRef ref(int n) {
    return new ConceptRef(concept(n));
  }

  /** A synthetic reviewer / sealing actor (stands in for a Supabase Auth sub). */
  static UUID actor(int n) {
    return id('d', n);
  }
}
