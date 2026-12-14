package dev.kpssos.platform.assessment.store;

/**
 * How a result section or topic resolves to Curriculum v1 (V021 {@code chk_result_section_mapping} / {@code
 * chk_result_topic_mapping}; D-W9-4). The wire value is the stored text, exactly.
 *
 * <ul>
 *   <li>{@link #MAPPED} — the legacy id resolved through {@code legacy_subject_id} / {@code legacy_topic_id}; the
 *       Curriculum id is stored (and present iff MAPPED, enforced by V021);
 *   <li>{@link #UNMAPPED} — the legacy id did not resolve; it is kept verbatim and no Curriculum id is invented;
 *   <li>{@link #NOT_APPLICABLE} — an attempt section keyed by the Question Bank subject wire value (sections only; a topic
 *       row is never NOT_APPLICABLE).
 * </ul>
 */
public enum MappingStatus {
  MAPPED,
  UNMAPPED,
  NOT_APPLICABLE;

  /** The stored text. */
  public String wire() {
    return name();
  }

  /** The status of a stored value; any other text is a defect (fail closed). */
  public static MappingStatus fromWire(String value) {
    for (MappingStatus status : values()) {
      if (status.name().equals(value)) {
        return status;
      }
    }
    throw new IllegalArgumentException("not a V021 mapping status: " + value);
  }
}
