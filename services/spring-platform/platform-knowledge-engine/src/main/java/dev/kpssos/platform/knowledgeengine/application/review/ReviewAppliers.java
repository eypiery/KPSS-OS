package dev.kpssos.platform.knowledgeengine.application.review;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.application.graph.InvalidLegacyFactException;
import dev.kpssos.platform.knowledgeengine.application.graph.KeApplyScope;
import dev.kpssos.platform.knowledgeengine.application.graph.KeOpApplier;
import dev.kpssos.platform.knowledgeengine.application.graph.ParityIncidentKind;
import dev.kpssos.platform.knowledgeengine.domain.ContentRef;
import dev.kpssos.platform.knowledgeengine.domain.FourEyes;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates;
import dev.kpssos.platform.knowledgeengine.domain.ReviewOutcome;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * The three REVIEW / VALIDATION op appliers of the shadow apply (W5-G2; Core {@code DrizzleReviewService} and
 * {@code DrizzleValidationService}, {@code src/services/knowledge-engine/drizzle/{review,validation}.service.ts}), one
 * class per op, contributed to the shared dispatcher as {@link KeOpApplier}s:
 *
 * <ul>
 *   <li>{@code review.submit_outcome} — four-eyes over the mirror's {@code block_version.created_by} (B {@link FourEyes});
 *       the reviewer must be the actor; one {@code review_record};
 *   <li>{@code review.assert_exit} — role-UNGATED; the nested {@code validation.run}'s recorded row re-evaluated over the
 *       registry and the exit gate (B {@link ReviewGates}) evaluated over it; the row stored as evidence;
 *   <li>{@code validation.run} — role-UNGATED; the entity (and, version-targeted, the version) must exist; the recorded
 *       row re-evaluated over the registry; stored as evidence.
 * </ul>
 *
 * The validation engine is not ported (brief risk 9): Spring never recomputes WHICH rules a run violates, it proves the
 * recorded run is one Core's engine could have produced under the mirror's registry ({@link RecordedValidation}).
 */
public final class ReviewAppliers {

  private ReviewAppliers() {}

  /** One applier per review / validation op. */
  public static List<KeOpApplier> all() {
    return List.of(new SubmitOutcome(), new AssertExit(), new ValidationRun());
  }

  /** {@code <table>:<uuid>} of a fact, or an invalid-fact failure (Core's {@code parseEntityRef} threw before writing). */
  static ContentRef contentRef(String entityRef, String what) {
    try {
      return ContentRef.parse(entityRef);
    } catch (IllegalArgumentException e) {
      throw new InvalidLegacyFactException(what + " is not a <table>:<uuid> entity reference");
    }
  }

  /** The recorded run of a validation-writing op: exactly ONE row (a run that threw wrote nothing and emitted no fact). */
  static RecordedValidation.Row onlyRun(KeApplyScope scope) {
    List<ObjectNode> rows = scope.fact().validationResults();
    scope.expectRule(rows.size() == 1, "the op records " + rows.size() + " validation_result rows; one validation run writes exactly one");
    return RecordedValidation.row(rows.get(0));
  }

  /** Re-evaluates the recorded run (a {@link RecordedValidation.Divergence} becomes a domain-rule incident). */
  static ReviewGates.RecordedValidationRun evaluate(KeApplyScope scope, RecordedValidation.Row row, String entityRef, String version, String phase) {
    try {
      RecordedValidation.requireTarget(row, entityRef, version);
      return RecordedValidation.evaluate(row, phase, new ValidationRuleRegistry(scope.jdbc()));
    } catch (RecordedValidation.Divergence divergence) {
      throw scope.reject(ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, divergence.getMessage());
    }
  }

  /** A server-derived identity of the op's input must be the actor Core authorized (else the role re-check is void). */
  static void requireActor(KeApplyScope scope, UUID identity, String field) {
    if (!scope.fact().actorUserId().equals(identity)) {
      throw scope.reject(ParityIncidentKind.AUTHORIZATION_DENIED, "input." + field + " is not the fact's actor");
    }
  }

  /**
   * {@code review.submit_outcome} ({@code submitOutcome}): Core wrote the record only after the four-eyes check passed
   * ({@code author_unknown} / {@code reviewer_is_author} wrote nothing and emitted no fact), so the same check over the
   * mirror must accept; the record's id and {@code created_at} are Core's ({@code generated.rows}).
   */
  static final class SubmitOutcome implements KeOpApplier {

    record Input(String contentRef, String contentVersion, UUID reviewerId, String outcome, JsonNode violatedCodes, String ruleVersions) {}

    static Input decode(KeApplyScope scope) {
      JsonNode codes = scope.inputNode("violatedCodes");
      if (!codes.isArray()) {
        throw new InvalidLegacyFactException("input.violatedCodes must be an array");
      }
      codes.forEach(
          c -> {
            if (!c.isTextual()) {
              throw new InvalidLegacyFactException("input.violatedCodes[] must be text");
            }
          });
      String outcome = scope.inputText("outcome");
      ReviewOutcome.fromWire(outcome).orElseThrow(() -> new InvalidLegacyFactException("input.outcome is not a review outcome"));
      return new Input(
          scope.inputText("contentRef"), scope.inputText("contentVersion"), scope.inputUuid("reviewerId"), outcome, codes, scope.inputText("ruleVersions"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.ReviewSubmitOutcome;
    }

    @Override
    public void apply(KeApplyScope scope) {
      Input in = decode(scope);
      requireActor(scope, in.reviewerId(), "reviewerId");
      String author = null;
      try {
        ContentRef ref = ContentRef.parse(in.contentRef());
        if (ref.isBlock()) {
          UUID blockId = KeApplyScope.toUuid(ref.requireBlockId(), "input.contentRef id");
          author = new ReviewMirror(scope.jdbc()).blockVersionAuthor(blockId, in.contentVersion()).filter(a -> !a.isEmpty()).orElse(null);
        }
      } catch (IllegalArgumentException | InvalidLegacyFactException unknown) {
        author = null; // Core: an unparsable reference is `author_unknown` (fail-closed), never a raw error
      }
      FourEyes.Decision decision = FourEyes.decide(in.contentRef(), author, in.reviewerId().toString());
      scope.expectRule(decision == FourEyes.Decision.ACCEPTED, "four-eyes: the mirror decides " + decision.wire() + ", Core recorded the outcome");
      ObjectNode generated = scope.onlyGeneratedRow(KeAuthoringTable.ReviewRecord);
      scope.insertReviewRecord(
          scope.generatedRowId(generated),
          in.contentRef(),
          in.contentVersion(),
          in.reviewerId(),
          in.outcome(),
          in.violatedCodes(),
          in.ruleVersions(),
          scope.generatedTimestamp(generated, "created_at"));
    }
  }

  /**
   * {@code review.assert_exit} ({@code assertExit}, current-state targeting) — role-UNGATED (W3-4). Its only write is
   * the nested {@code validation.run} of phase {@code review} ({@code generated.nestedOps}); Core's gate verdict is not
   * recorded, so Spring evaluates it over the recorded run and the mirror's approvals and checks the one invariant Core
   * guarantees: EX-2 / EX-3 / EX-6 have no evidence source, so the gate can never pass.
   */
  static final class AssertExit implements KeOpApplier {

    static final String PHASE = "review";

    record Input(String contentRef) {}

    static Input decode(KeApplyScope scope) {
      return new Input(scope.inputText("contentRef"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.ReviewAssertExit;
    }

    @Override
    public boolean roleGated() {
      return false;
    }

    @Override
    public void apply(KeApplyScope scope) {
      Input in = decode(scope);
      ContentRef ref = contentRef(in.contentRef(), "input.contentRef");
      requireNestedRun(scope, in.contentRef());
      UUID id = KeApplyScope.toUuid(ref.id(), "input.contentRef id");
      ReviewMirror mirror = new ReviewMirror(scope.jdbc());
      scope.expectRule(mirror.exists(ref, id), "the validated " + ref.table() + " is not in the mirror");
      ReviewGates.RecordedValidationRun run = evaluate(scope, onlyRun(scope), in.contentRef(), null, PHASE);
      Optional<String> pointer = ref.isBlock() ? mirror.blockPointer(id) : Optional.empty();
      ReviewGates.GateResult gate = ReviewGates.exitForCurrentState(in.contentRef(), Optional.of(run), pointer, mirror.verdicts(in.contentRef()));
      scope.expectRule(!gate.passed(), "the exit gate evaluated over the recorded run passes, which Core's assertExit never does");
      scope.storeValidationEvidence();
    }

    /** {@code generated.nestedOps} = exactly the {@code validation.run} of this content in phase {@code review}. */
    private static void requireNestedRun(KeApplyScope scope, String contentRef) {
      JsonNode nested = scope.generatedNode("nestedOps");
      if (nested == null || !nested.isArray() || nested.size() != 1) {
        throw new InvalidLegacyFactException("generated.nestedOps must hold exactly the nested validation.run");
      }
      JsonNode run = nested.get(0);
      JsonNode input = run.path("input");
      if (!KeAuthoringOp.ValidationRun.wireValue().equals(run.path("op").asText(null))
          || !contentRef.equals(input.path("entityRef").asText(null))
          || !PHASE.equals(input.path("phase").asText(null))
          || input.has("version")) {
        throw new InvalidLegacyFactException("generated.nestedOps[0] is not the review-phase validation.run of input.contentRef");
      }
    }
  }

  /**
   * {@code validation.run} ({@code runForPhase} / {@code runForVersion}) — role-UNGATED (W3-4). Core wrote the row only
   * after the snapshot loaded: the entity (and for {@code runForVersion}, a block / fact node and its exact version) must
   * be in the mirror; the recorded row must be one the engine could produce for the phase under the mirror's registry.
   */
  static final class ValidationRun implements KeOpApplier {

    record Input(String entityRef, String version, String phase) {}

    static Input decode(KeApplyScope scope) {
      JsonNode version = scope.fact().input().get("version");
      if (version != null && !version.isTextual()) {
        throw new InvalidLegacyFactException("input.version must be text");
      }
      String phase = scope.inputText("phase");
      if (!RecordedValidation.PHASE_LEVELS.containsKey(phase)) {
        throw new InvalidLegacyFactException("input.phase is not a validation phase");
      }
      return new Input(scope.inputText("entityRef"), version == null ? null : version.textValue(), phase);
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.ValidationRun;
    }

    @Override
    public boolean roleGated() {
      return false;
    }

    @Override
    public void apply(KeApplyScope scope) {
      Input in = decode(scope);
      ContentRef ref = contentRef(in.entityRef(), "input.entityRef");
      UUID id = KeApplyScope.toUuid(ref.id(), "input.entityRef id");
      ReviewMirror mirror = new ReviewMirror(scope.jdbc());
      scope.expectRule(mirror.exists(ref, id), "the validated " + ref.table() + " is not in the mirror");
      if (in.version() != null) {
        scope.expectRule(
            mirror.versionExists(ref, id, in.version()), "the validated " + ref.table() + " version " + in.version() + " is not in the mirror");
      }
      evaluate(scope, onlyRun(scope), in.entityRef(), in.version(), in.phase());
      scope.storeValidationEvidence();
    }
  }
}
