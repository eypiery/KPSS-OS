package dev.kpssos.platform.learning.concept;

import dev.kpssos.platform.learning.domain.glk.GlkBaselineRow;
import dev.kpssos.platform.learning.domain.glk.GlkUnmappedTopic;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRow;
import dev.kpssos.platform.learning.domain.sr.GlobalSrStateDraft;
import dev.kpssos.platform.learning.domain.sr.SrMergeAudit;
import dev.kpssos.platform.learning.domain.sr.SrMergeUnmapped;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.UUID;

/**
 * W7-E — the output of {@link ConceptStage} for one learner.
 *
 * <p>{@link Status#DERIVED}: {@link #concepts} holds one {@link ConceptOutcome} per affected concept, where an EMPTY
 * part means "no row" (the writer deletes a stored one). Any other status writes ZERO concept-keyed rows (T9): {@link
 * Status#NOT_READY} (the fan-in is unavailable: NOT_READY / NO_EFFECTIVE_MAPPING, recorded by the backfill as {@code
 * MAPPING_NOT_SEALED}) or {@link Status#RULE_INPUT_REJECTED} (the port answers contradict one effective mapping — a
 * rule's typed rejection, never guessed around).
 *
 * @param reason {@code null} for DERIVED; the fan-in outcome or the rule rejection otherwise
 * @param mappingId the effective mapping (DERIVED only)
 */
public record ConceptStageResult(
    Status status,
    String reason,
    UUID mappingId,
    UUID curriculumVersionId,
    SortedMap<UUID, ConceptOutcome> concepts,
    List<GlkUnmappedTopic> unmappedTopics,
    List<SrMergeUnmapped> unmappedSrItems) {

  public enum Status {
    DERIVED,
    NOT_READY,
    RULE_INPUT_REJECTED
  }

  /** The concept-keyed state of one {@code (user, concept)}; an empty part means "no row". */
  public record ConceptOutcome(
      UUID conceptId,
      Optional<GlkBaselineRow> glk,
      Optional<GlobalSrStateDraft> srState,
      Optional<SrMergeAudit> srAudit,
      Optional<PrepConceptProgressRow> progress) {
    public ConceptOutcome {
      Objects.requireNonNull(conceptId, "conceptId");
      Objects.requireNonNull(glk, "glk");
      Objects.requireNonNull(srState, "srState");
      Objects.requireNonNull(srAudit, "srAudit");
      Objects.requireNonNull(progress, "progress");
      if (srState.isPresent() && srAudit.isEmpty()) {
        throw new IllegalArgumentException("an SR state always has its merge audit");
      }
    }
  }

  public ConceptStageResult {
    Objects.requireNonNull(status, "status");
    if ((status == Status.DERIVED) != (reason == null)) {
      throw new IllegalArgumentException("a reason is present iff the stage did not derive");
    }
    TreeMap<UUID, ConceptOutcome> copy = new TreeMap<>(ConceptStage.ID_ORDER);
    copy.putAll(Objects.requireNonNull(concepts, "concepts"));
    if (status != Status.DERIVED && !copy.isEmpty()) {
      throw new IllegalArgumentException("a stage that did not derive writes zero concept rows");
    }
    concepts = Collections.unmodifiableSortedMap(copy);
    unmappedTopics = List.copyOf(Objects.requireNonNull(unmappedTopics, "unmappedTopics"));
    unmappedSrItems = List.copyOf(Objects.requireNonNull(unmappedSrItems, "unmappedSrItems"));
  }

  static ConceptStageResult refused(Status status, String reason) {
    return new ConceptStageResult(status, reason, null, null, new TreeMap<>(), List.of(), List.of());
  }

  /** True iff the stage derived concept-keyed state (readiness READY and consistent inputs). */
  public boolean derived() {
    return status == Status.DERIVED;
  }
}
