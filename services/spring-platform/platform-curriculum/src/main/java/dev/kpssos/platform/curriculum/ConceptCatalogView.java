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
 * <p>The one adapter is {@code conceptcatalog.SpringKeShadowConceptCatalog} (W5-J, LOCAL EVIDENCE
 * ONLY, catalog label {@code spring-ke-shadow}): it answers from the Spring Knowledge Engine shadow
 * through the KE concept-usability query contract types only. Synthetic test doubles in {@code
 * src/test} remain. No network, no foreign-database, no Core-KE access exists or may be added here.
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
