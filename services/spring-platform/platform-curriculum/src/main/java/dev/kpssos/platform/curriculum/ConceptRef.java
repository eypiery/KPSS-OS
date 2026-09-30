package dev.kpssos.platform.curriculum;

import java.util.UUID;

/**
 * An ID-ONLY reference to a Knowledge Engine Concept (PLATFORM_ARCHITECTURE §FTA10: "canonical Concept
 * identity is owned by Knowledge Engine"). It deliberately carries NOTHING but the identifier — no
 * name, subject, status, alias or lifecycle — so Curriculum Registry cannot come to own or shadow any
 * part of a Concept. Whether the id exists and is usable is answered only by a {@link
 * ConceptCatalogView} at validation time.
 */
public record ConceptRef(UUID id) {

  private static final UUID NIL = new UUID(0L, 0L);

  public ConceptRef {
    if (id == null || NIL.equals(id)) throw new IllegalArgumentException("concept id is required");
  }
}
