package dev.kpssos.platform.curriculum;

/**
 * What a {@link ConceptCatalogView} may tell Curriculum Registry about a concept it knows: whether a
 * mapping may point at it. Deliberately minimal — the Knowledge Engine's own status vocabulary (draft,
 * review, approved, published, deprecated, archived) is NOT re-modelled here; the eventual adapter
 * decides which of those count as usable.
 */
public enum ConceptUsability {
  USABLE,
  NOT_USABLE
}
