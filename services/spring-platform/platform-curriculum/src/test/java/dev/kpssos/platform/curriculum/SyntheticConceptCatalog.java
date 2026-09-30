package dev.kpssos.platform.curriculum;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * A deterministic, CLEARLY-SYNTHETIC {@link ConceptCatalogView} — the ONLY kind of implementation that
 * exists (no production adapter, no network, no foreign database). Its label says so, and that label is
 * recorded on every seal it validates, so a synthetic validation can never be mistaken for a real one.
 * The concept ids it knows are the obviously-synthetic values of {@link SyntheticConcepts}.
 */
final class SyntheticConceptCatalog implements ConceptCatalogView {

  static final String LABEL = "synthetic-test-catalog-v1";

  private final Map<UUID, ConceptUsability> known = new HashMap<>();

  SyntheticConceptCatalog usable(int... concepts) {
    for (int c : concepts) known.put(SyntheticConcepts.concept(c), ConceptUsability.USABLE);
    return this;
  }

  SyntheticConceptCatalog notUsable(int... concepts) {
    for (int c : concepts) known.put(SyntheticConcepts.concept(c), ConceptUsability.NOT_USABLE);
    return this;
  }

  @Override
  public String catalogLabel() {
    return LABEL;
  }

  @Override
  public Optional<ConceptUsability> usability(UUID conceptId) {
    return Optional.ofNullable(known.get(conceptId));
  }
}
