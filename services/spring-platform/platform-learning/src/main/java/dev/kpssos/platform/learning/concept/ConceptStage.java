package dev.kpssos.platform.learning.concept;

import dev.kpssos.platform.learning.concept.ConceptStageResult.ConceptOutcome;
import dev.kpssos.platform.learning.concept.ConceptStageResult.Status;
import dev.kpssos.platform.learning.domain.glk.ConceptFanInMap;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineResult;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineRow;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineRule;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineRuleV1;
import dev.kpssos.platform.learning.domain.glk.GlkTopicInput;
import dev.kpssos.platform.learning.domain.glk.GlkTopicOutcome;
import dev.kpssos.platform.learning.domain.mapping.TopicResolution;
import dev.kpssos.platform.learning.domain.mapping.TopicResolutionOutcome;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRow;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRule;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRuleV1;
import dev.kpssos.platform.learning.domain.progress.PrepTopicCompletion;
import dev.kpssos.platform.learning.domain.sr.EarliestDueAnchorMergePolicyV1;
import dev.kpssos.platform.learning.domain.sr.GlobalSrStateDraft;
import dev.kpssos.platform.learning.domain.sr.SrMergeAudit;
import dev.kpssos.platform.learning.domain.sr.SrMergeInput;
import dev.kpssos.platform.learning.domain.sr.SrMergePolicy;
import dev.kpssos.platform.learning.domain.sr.SrMergeResult;
import dev.kpssos.platform.learning.domain.sr.SrMergeUnmapped;
import dev.kpssos.platform.learning.port.ConceptFanIn;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.ResolutionOutcome;
import dev.kpssos.platform.learning.port.TopicRefResolution;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

/**
 * W7-E — THE concept stage (WAVE7_EXECUTION_BRIEF §2 T21, D-W7-24): one pure function, with no store access, that turns
 * a learner's mirror state into its concept-keyed state for a set of affected concepts — GLK rule v1 with its
 * contributors ({@code glk-baseline-v1}, D-W7-10), SR merge policy v1 ({@code sr-merge-v1-earliest-due-anchor}, D-W7-8)
 * and concept-level Preparation progress ({@code prep-concept-progress-v1}, D-W7-29). W7-E's backfill and W7-F's
 * operation service both call it, so {@code replay(1..W) = backfill at W} compares one implementation against itself.
 *
 * <p><b>Readiness gate (T9).</b> It derives only from an {@link ConceptFanInResult.Available} fan-in (the port answers
 * {@code Available} only for the effective sealed mapping under READY); {@code Unavailable} → {@link Status#NOT_READY}
 * with ZERO concept rows. The fan-in is the effective mapping's WHOLE per-concept fan-in (T3), never the learner's own
 * topics: GLK contributors are the fan-in topics with a legacy row, {@code contributingTopicIds} is the whole fan-in, and
 * a fan-in topic with no legacy row counts as not completed.
 *
 * <p><b>Consistency (fail closed).</b> A MAPPED resolution naming another mapping, a fan-in of another curriculum
 * version, or a rule's typed rejection (e.g. two legacy refs resolving to one curriculum topic) → {@link
 * Status#RULE_INPUT_REJECTED} with zero concept rows; nothing is guessed around.
 *
 * <p>Deterministic: independent of every input order (each rule is; this class only groups by concept id).
 */
public final class ConceptStage {

  /** The one id order of the Learning rules (lowercase UUID text). */
  public static final Comparator<UUID> ID_ORDER = ConceptFanInMap.ID_ORDER;

  private final GlkBaselineRule glkRule;
  private final SrMergePolicy srPolicy;
  private final PrepConceptProgressRule prepRule;

  public ConceptStage(GlkBaselineRule glkRule, SrMergePolicy srPolicy, PrepConceptProgressRule prepRule) {
    this.glkRule = Objects.requireNonNull(glkRule, "glkRule");
    this.srPolicy = Objects.requireNonNull(srPolicy, "srPolicy");
    this.prepRule = Objects.requireNonNull(prepRule, "prepRule");
  }

  /** The Wave 7 defaults: {@code glk-baseline-v1}, {@code sr-merge-v1-earliest-due-anchor}, {@code prep-concept-progress-v1}. */
  public static ConceptStage v1() {
    return new ConceptStage(new GlkBaselineRuleV1(), new EarliestDueAnchorMergePolicyV1(), new PrepConceptProgressRuleV1());
  }

  public String glkRuleId() {
    return glkRule.ruleId();
  }

  public String srPolicyId() {
    return srPolicy.policyId();
  }

  public String prepRuleId() {
    return prepRule.ruleId();
  }

  public ConceptStageResult derive(ConceptStageInput in) {
    Objects.requireNonNull(in, "in");
    if (!(in.fanIn() instanceof ConceptFanInResult.Available available)) {
      return ConceptStageResult.refused(Status.NOT_READY, ((ConceptFanInResult.Unavailable) in.fanIn()).outcome().name());
    }
    ConceptFanIn fan = available.fanIn();
    if (!fan.curriculumVersionId().equals(in.curriculumVersionId())) {
      return ConceptStageResult.refused(Status.RULE_INPUT_REJECTED, "CURRICULUM_VERSION_MISMATCH");
    }
    for (ConceptResolution r : in.resolutions().values()) {
      if (r.outcome() == ResolutionOutcome.MAPPED && !fan.mappingId().equals(r.mappingId())) {
        return ConceptStageResult.refused(Status.RULE_INPUT_REJECTED, "MAPPING_MISMATCH");
      }
    }

    GlkBaselineResult glk;
    List<PrepConceptProgressRow> progress;
    SrMergeResult sr;
    try {
      glk = glkRule.apply(fan.mappingId(), fan.curriculumVersionId(), fan.fanIn(), glkInputs(in));
      progress = prepRule.apply(fan.mappingId(), fan.fanIn(), completions(in));
      sr = srPolicy.merge(new SrMergeInput(in.srItems(), in.wrongAnswers(), topicResolutions(in)));
    } catch (GlkBaselineRuleV1.InputRejected e) {
      return ConceptStageResult.refused(Status.RULE_INPUT_REJECTED, e.rejection().name());
    } catch (PrepConceptProgressRuleV1.InputRejected e) {
      return ConceptStageResult.refused(Status.RULE_INPUT_REJECTED, "PREP_" + e.rejection().name());
    } catch (IllegalArgumentException e) {
      return ConceptStageResult.refused(Status.RULE_INPUT_REJECTED, "INCONSISTENT_INPUT");
    }

    Set<UUID> affected = new TreeSet<>(ID_ORDER);
    affected.addAll(in.affectedConcepts().orElse(fan.fanIn().keySet()));

    Map<UUID, GlkBaselineRow> glkByConcept = new HashMap<>();
    glk.rows().forEach(r -> glkByConcept.put(r.conceptId(), r));
    Map<UUID, PrepConceptProgressRow> progressByConcept = new HashMap<>();
    progress.forEach(r -> progressByConcept.put(r.conceptId(), r));
    Map<UUID, GlobalSrStateDraft> stateByConcept = new HashMap<>();
    sr.states().forEach(s -> stateByConcept.put(s.key().conceptId(), s));
    Map<UUID, SrMergeAudit> auditByConcept = new HashMap<>();
    sr.audits().forEach(a -> auditByConcept.put(a.conceptId(), a));

    TreeMap<UUID, ConceptOutcome> concepts = new TreeMap<>(ID_ORDER);
    for (UUID concept : affected) {
      concepts.put(
          concept,
          new ConceptOutcome(
              concept,
              Optional.ofNullable(glkByConcept.get(concept)),
              Optional.ofNullable(stateByConcept.get(concept)),
              Optional.ofNullable(auditByConcept.get(concept)),
              Optional.ofNullable(progressByConcept.get(concept))));
    }
    List<SrMergeUnmapped> srUnmapped = new ArrayList<>(sr.unmapped());
    return new ConceptStageResult(
        Status.DERIVED, null, fan.mappingId(), fan.curriculumVersionId(), concepts, glk.unmapped(), srUnmapped);
  }

  private static List<GlkTopicInput> glkInputs(ConceptStageInput in) {
    List<GlkTopicInput> out = new ArrayList<>(in.topics().size());
    for (ConceptStageInput.TopicState t : in.topics()) {
      ConceptResolution r = in.resolutions().get(t.topicKey());
      GlkTopicOutcome outcome = r == null ? GlkTopicOutcome.UNKNOWN_TOPIC_KEY : GlkTopicOutcome.valueOf(r.outcome().name());
      List<UUID> concepts = r == null ? List.of() : r.conceptIds();
      out.add(new GlkTopicInput(t.topicKey(), topicId(in, t.topicKey()), outcome, concepts, t.masteryScore(), t.masteryCalculated()));
    }
    return out;
  }

  private static List<PrepTopicCompletion> completions(ConceptStageInput in) {
    List<PrepTopicCompletion> out = new ArrayList<>(in.topics().size());
    for (ConceptStageInput.TopicState t : in.topics()) {
      UUID id = topicId(in, t.topicKey());
      if (id != null) {
        out.add(new PrepTopicCompletion(id, t.isCompleted()));
      }
    }
    return out;
  }

  private static Map<String, TopicResolution> topicResolutions(ConceptStageInput in) {
    Map<String, TopicResolution> out = new HashMap<>();
    in.resolutions()
        .forEach(
            (ref, r) ->
                out.put(ref, new TopicResolution(null, TopicResolutionOutcome.valueOf(r.outcome().name()), r.conceptIds())));
    return out;
  }

  private static UUID topicId(ConceptStageInput in, String ref) {
    TopicRefResolution r = in.topicIds().get(ref);
    return r == null ? null : r.curriculumTopicId();
  }
}
