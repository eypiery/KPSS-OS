package dev.kpssos.platform.curriculum;

import java.util.Optional;
import java.util.UUID;

/**
 * A CONSUMER-OWNED, read-only view of "which concepts exist and may be referenced" — the only thing
 * Curriculum Registry needs from the Knowledge Engine to validate a mapping (MIGRATION_ROADMAP §M13.3
 * "validated and governed"). It is NOT a cross-context contract and NOT a Concept model: it answers
 * yes / no / unknown for an id and nothing else (no subject, no name — subject compatibility is not
 * supported by any accepted domain evidence, so it is deliberately absent).
 *
 * <p>THERE IS NO PRODUCTION ADAPTER. The Spring Knowledge Engine and any KE lookup/status contract are
 * Wave 5 (PLATFORM_ARCHITECTURE §FTA10; MIGRATION_ROADMAP §M15). This interface lives in {@code
 * src/main} only so validation has a seam; the ONLY implementations are deterministic synthetic test
 * doubles in {@code src/test}. No network, no foreign-database, no Core-KE access exists or may be
 * added here.
 */
public interface ConceptCatalogView {

  /**
   * A stable label naming the catalog this view answers from. It is recorded verbatim on the seal so
   * the provenance of a validation is never ambiguous (a synthetic test catalog can never be mistaken
   * for a real one).
   */
  String catalogLabel();

  /** @return empty if the concept is UNKNOWN to this catalog */
  Optional<ConceptUsability> usability(UUID conceptId);
}
