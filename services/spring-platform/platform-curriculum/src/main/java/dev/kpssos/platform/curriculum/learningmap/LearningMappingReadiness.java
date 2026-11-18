package dev.kpssos.platform.curriculum.learningmap;

import dev.kpssos.platform.curriculum.ConceptUsability;
import dev.kpssos.platform.curriculum.conceptcatalog.SpringKeShadowConceptCatalog;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * Learning mapping readiness (WAVE7_EXECUTION_BRIEF §1 C13, §2 T9, D-W7-13 / D-W7-15): a V012 seal admits {@code
 * needs_concept} topics, so <b>sealed is not Learning-ready</b>. A curriculum version is {@link Kind#READY} only when
 * ALL of these hold, all-or-nothing per mapping:
 *
 * <ol>
 *   <li>it has an EFFECTIVE (sealed) mapping — else {@link Kind#NO_EFFECTIVE_MAPPING};
 *   <li>the seal's catalog label is {@value SpringKeShadowConceptCatalog#LABEL}, or contains {@code synthetic} under the
 *       test profile only — a synthetic label outside it is {@link Kind#SYNTHETIC_CATALOG_LABEL}, any other label {@link
 *       Kind#UNACCEPTED_CATALOG_LABEL};
 *   <li>zero topics of the mapping are sealed as anything but {@code mapped} (D-W7-13: all 104 topics are learner
 *       relevant) — else {@link Kind#NEEDS_CONCEPT_TOPICS} with the count;
 *   <li>every mapped concept is {@code USABLE} in a FRESH Knowledge Engine shadow catalog (one new view per evaluation): a
 *       redirected, deprecated, unpublished or unknown concept is not usable and is never followed (D-W7-15) — else
 *       {@link Kind#CONCEPT_NOT_USABLE} with the count of distinct concepts; a catalog that cannot answer ({@code
 *       SHADOW_NOT_READY}, or no catalog wired) is {@link Kind#CATALOG_NOT_READY}.
 * </ol>
 *
 * Any other failure (a broken catalog response, a database error) propagates: fail closed, never READY by accident.
 */
public final class LearningMappingReadiness {

  /** The readiness verdict kinds. */
  public enum Kind {
    READY,
    NO_EFFECTIVE_MAPPING,
    NEEDS_CONCEPT_TOPICS,
    SYNTHETIC_CATALOG_LABEL,
    UNACCEPTED_CATALOG_LABEL,
    CONCEPT_NOT_USABLE,
    CATALOG_NOT_READY
  }

  /**
   * One verdict.
   *
   * @param kind the kind
   * @param count the offending topic / concept count ({@code NEEDS_CONCEPT_TOPICS}, {@code CONCEPT_NOT_USABLE}); else 0
   * @param snapshot the effective mapping the verdict was computed over; empty iff {@code NO_EFFECTIVE_MAPPING}
   */
  public record Verdict(Kind kind, int count, Optional<EffectiveMappingSnapshot> snapshot) {
    public Verdict {
      Objects.requireNonNull(kind, "kind");
      Objects.requireNonNull(snapshot, "snapshot");
      if (count < 0) throw new IllegalArgumentException("count must not be negative");
      if ((kind == Kind.NO_EFFECTIVE_MAPPING) != snapshot.isEmpty()) {
        throw new IllegalArgumentException("a snapshot is present iff the version has an effective mapping");
      }
    }

    public boolean ready() {
      return kind == Kind.READY;
    }

    /** The effective mapping id, or {@code null} when there is none. */
    public UUID mappingId() {
      return snapshot.map(EffectiveMappingSnapshot::mappingId).orElse(null);
    }

    /** The seal's catalog label, or {@code null} when there is no effective mapping. */
    public String catalogLabel() {
      return snapshot.map(EffectiveMappingSnapshot::catalogLabel).orElse(null);
    }

    @Override
    public String toString() {
      return count > 0 ? kind + "(" + count + ")" : kind.name();
    }
  }

  private final EffectiveMappingSnapshotReader reader;
  private final Supplier<SpringKeShadowConceptCatalog> freshCatalog;
  private final boolean testProfile;

  /**
   * @param reader the effective mapping reader
   * @param freshCatalog a NEW Knowledge Engine shadow catalog view per call (the app passes {@code catalogs::newCatalog});
   *     a supplier answering {@code null} means no catalog is wired ({@link Kind#CATALOG_NOT_READY})
   * @param testProfile true only under the test profile: the only case a {@code synthetic} seal label is accepted
   */
  public LearningMappingReadiness(EffectiveMappingSnapshotReader reader, Supplier<SpringKeShadowConceptCatalog> freshCatalog, boolean testProfile) {
    this.reader = Objects.requireNonNull(reader, "reader");
    this.freshCatalog = Objects.requireNonNull(freshCatalog, "freshCatalog");
    this.testProfile = testProfile;
  }

  /** True iff a synthetic seal label is accepted (test profile only). */
  public boolean testProfile() {
    return testProfile;
  }

  /** Evaluates readiness of one curriculum version now (a fresh catalog view per call). */
  public Verdict evaluate(UUID curriculumVersionId) {
    Optional<EffectiveMappingSnapshot> read = reader.read(curriculumVersionId);
    if (read.isEmpty()) return new Verdict(Kind.NO_EFFECTIVE_MAPPING, 0, Optional.empty());
    EffectiveMappingSnapshot snapshot = read.get();

    String label = snapshot.catalogLabel();
    if (!SpringKeShadowConceptCatalog.LABEL.equals(label)) {
      boolean synthetic = label.toLowerCase(Locale.ROOT).contains("synthetic");
      if (!synthetic) return new Verdict(Kind.UNACCEPTED_CATALOG_LABEL, 0, read);
      if (!testProfile) return new Verdict(Kind.SYNTHETIC_CATALOG_LABEL, 0, read);
    }

    int notMapped = snapshot.notMappedTopicCount();
    if (notMapped > 0) return new Verdict(Kind.NEEDS_CONCEPT_TOPICS, notMapped, read);

    SpringKeShadowConceptCatalog catalog = freshCatalog.get();
    if (catalog == null) return new Verdict(Kind.CATALOG_NOT_READY, 0, read);
    Map<UUID, Optional<ConceptUsability>> verdicts;
    try {
      verdicts = catalog.prefetch(snapshot.conceptIds());
    } catch (SpringKeShadowConceptCatalog.CatalogNotReadyException notReady) {
      return new Verdict(Kind.CATALOG_NOT_READY, 0, read);
    }
    int notUsable = 0;
    for (UUID concept : snapshot.conceptIds()) {
      Optional<ConceptUsability> usability = verdicts.get(concept);
      if (usability == null || usability.isEmpty() || usability.get() != ConceptUsability.USABLE) notUsable++;
    }
    if (notUsable > 0) return new Verdict(Kind.CONCEPT_NOT_USABLE, notUsable, read);
    return new Verdict(Kind.READY, 0, read);
  }
}
