package dev.kpssos.platform.curriculum;

/**
 * The Topic-level outcomes of a Topic -> Concept mapping — exactly the three cases MIGRATION_ROADMAP
 * §M13.3 names ("where a topic maps cleanly ... link it; where a topic has no concept ... ; ambiguous
 * cases are flagged for human review"). These names are this slice's own vocabulary, not an
 * architecture-level canonical enum.
 *
 * <ul>
 *   <li>{@link #MAPPED} — one OR MORE ID-only concept links;
 *   <li>{@link #NEEDS_CONCEPT} — no effective concept mapping. Curriculum Registry never creates a
 *       Concept; the topic stays unresolved for future Knowledge-Engine-governed resolution;
 *   <li>{@link #AMBIGUOUS} — cannot safely be chosen automatically; needs a human. Never effective:
 *       an artifact cannot be sealed while any topic is still ambiguous.
 * </ul>
 */
public enum MappingDisposition {
  MAPPED("mapped"),
  NEEDS_CONCEPT("needs_concept"),
  AMBIGUOUS("ambiguous");

  private final String wire;

  MappingDisposition(String wire) {
    this.wire = wire;
  }

  public String wire() {
    return wire;
  }

  public static MappingDisposition fromWire(String value) {
    for (MappingDisposition d : values()) {
      if (d.wire.equals(value)) return d;
    }
    throw new IllegalArgumentException("unknown mapping disposition: " + value);
  }
}
