package dev.kpssos.platform.knowledgeengine.domain;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Review entry / exit gate evaluation over RECORDED evidence — the pure decision logic of Core's
 * IO-bound {@code DrizzleReviewService} ({@code assertEntry}, {@code assertExit}, {@code
 * assertExitForVersion}, {@code validationDerivedFailures}, {@code outcomeToNextStatus}; brief
 * §1 C17). The Spring side does not re-run validation (the engine is not ported in W5): it
 * evaluates the verdicts Core recorded ({@code validation_result}, {@code review_record}) and the
 * block's link counts. The differential corpus drives the real Core service with fakes and pins
 * this class to it (tech-lead decision T5).
 *
 * <p>Fail-closed exactly like Core: EN-1/2/5/6/7 and EX-2/3/6 have no evidence source and always
 * fail; an unavailable validation verdict fails EX-1, EX-4 and EX-7; EX-5 needs an {@code
 * approve} verdict for the exact version.
 */
public final class ReviewGates {

  private ReviewGates() {}

  /** Entry criteria failed unconditionally (no evidence source exists in Core), in Core order. */
  private static final List<String> UNVERIFIABLE_ENTRY = List.of("EN-1", "EN-2", "EN-5", "EN-6", "EN-7");

  /** {@code EXIT_CRITERIA} codes, in Core order (the order of {@link GateResult#failedCriteria()}). */
  public static final List<String> EXIT_CRITERIA = List.of("EX-1", "EX-2", "EX-3", "EX-4", "EX-5", "EX-6", "EX-7");

  /**
   * Registry ids whose source code is in the EX-7 content-consistency family M-03..M-07
   * ({@code registry-data.ts}: VAL-3001..3004 = M-03..M-06, VAL-4001 = M-07).
   */
  static final Set<String> CONTENT_CONSISTENCY_RULE_IDS = Set.of("VAL-3001", "VAL-3002", "VAL-3003", "VAL-3004", "VAL-4001");

  /** Levels whose short-circuit blocks EX-7 (M-03..M-06 are L3, M-07 is L4). */
  private static final Set<String> CONTENT_CONSISTENCY_LEVELS = Set.of("L3_SEMANTIC", "L4_REFERENCE");

  /** Registry ids of the EX-4 editorial DoD family {@code EG · ED-1..10} (VAL-7025..VAL-7034). */
  static final Set<String> EDITORIAL_DOD_RULE_IDS =
      Set.of("VAL-7025", "VAL-7026", "VAL-7027", "VAL-7028", "VAL-7029", "VAL-7030", "VAL-7031", "VAL-7032", "VAL-7033", "VAL-7034");

  private static final String EDITORIAL_DOD_LEVEL = "L7_EDITORIAL";

  /** A recorded rule violation: the registry id and the category the run stamped on it. */
  public record RecordedViolation(String code, String category) {}

  /** A rule the run could not evaluate, by level. */
  public record RecordedNotEvaluated(String level) {}

  /** A recorded validation run for the content under review. */
  public record RecordedValidationRun(List<RecordedViolation> violations, List<RecordedNotEvaluated> notEvaluated) {
    public RecordedValidationRun {
      violations = List.copyOf(violations);
      notEvaluated = List.copyOf(notEvaluated);
    }
  }

  /** A recorded {@code review_record} verdict for the content. */
  public record ReviewVerdict(String contentVersion, String outcome) {}

  /** {@code { passed, failedCriteria }}. */
  public record GateResult(boolean passed, List<String> failedCriteria) {
    public GateResult {
      failedCriteria = List.copyOf(failedCriteria);
    }
  }

  /**
   * {@code assertEntry}: EN-1/2/5/6/7 always fail; EN-3 fails unless the content is a block with at
   * least one learning objective AND one concept link. An invalid reference (or a blank block id)
   * throws, as in Core.
   */
  public static GateResult entry(String contentRef, int learningObjectiveCount, int conceptCount) {
    Set<String> failed = new LinkedHashSet<>(UNVERIFIABLE_ENTRY);
    ContentRef ref = ContentRef.parse(contentRef);
    if (ref.isBlock()) {
      ref.requireBlockId();
      if (learningObjectiveCount == 0 || conceptCount == 0) failed.add("EN-3");
    } else {
      failed.add("EN-3");
    }
    return new GateResult(failed.isEmpty(), new ArrayList<>(failed));
  }

  /**
   * {@code assertExit} (current-state targeting): the recorded run for the content and EX-5 against
   * the block's {@code latest_published_version} pointer. {@code latestPublishedVersion} is empty
   * when the block is missing or has never been published.
   */
  public static GateResult exitForCurrentState(
      String contentRef,
      Optional<RecordedValidationRun> run,
      Optional<String> latestPublishedVersion,
      List<ReviewVerdict> verdicts) {
    Set<String> failed = new LinkedHashSet<>(List.of("EX-2", "EX-3", "EX-6"));
    failed.addAll(validationFailures(run));
    if (!hasCurrentStateApproval(contentRef, latestPublishedVersion, verdicts)) failed.add("EX-5");
    return ordered(failed);
  }

  /** {@code assertExitForVersion}: the recorded run for that version, EX-5 against that exact version. */
  public static GateResult exitForVersion(
      String contentRef, String contentVersion, Optional<RecordedValidationRun> run, List<ReviewVerdict> verdicts) {
    Set<String> failed = new LinkedHashSet<>(List.of("EX-2", "EX-3", "EX-6"));
    failed.addAll(validationFailures(run));
    if (!hasApproval(contentVersion, verdicts)) failed.add("EX-5");
    return ordered(failed);
  }

  /** {@code outcomeToNextStatus}: approve → published, rework → draft, reject → rejected. */
  public static String outcomeToNextStatus(ReviewOutcome outcome) {
    return switch (outcome) {
      case APPROVE -> "published";
      case REWORK -> "draft";
      case REJECT -> "rejected";
    };
  }

  /** {@code validationDerivedFailures}, or EX-1/EX-4/EX-7 when no verdict could be produced. */
  static Set<String> validationFailures(Optional<RecordedValidationRun> maybeRun) {
    Set<String> failed = new LinkedHashSet<>();
    if (maybeRun.isEmpty()) {
      failed.add("EX-1");
      failed.add("EX-4");
      failed.add("EX-7");
      return failed;
    }
    RecordedValidationRun run = maybeRun.get();
    boolean mandatoryViolation = run.violations().stream().anyMatch(v -> "mandatory".equals(v.category()));
    if (mandatoryViolation || !run.notEvaluated().isEmpty()) failed.add("EX-1");

    boolean consistencyViolation = run.violations().stream().anyMatch(v -> CONTENT_CONSISTENCY_RULE_IDS.contains(v.code()));
    boolean consistencyBlocked = run.notEvaluated().stream().anyMatch(n -> CONTENT_CONSISTENCY_LEVELS.contains(n.level()));
    if (consistencyViolation || consistencyBlocked) failed.add("EX-7");

    boolean editorialViolation = run.violations().stream().anyMatch(v -> EDITORIAL_DOD_RULE_IDS.contains(v.code()));
    boolean editorialBlocked = run.notEvaluated().stream().anyMatch(n -> EDITORIAL_DOD_LEVEL.equals(n.level()));
    if (editorialViolation || editorialBlocked) failed.add("EX-4");
    return failed;
  }

  private static boolean hasCurrentStateApproval(String contentRef, Optional<String> latestPublishedVersion, List<ReviewVerdict> verdicts) {
    ContentRef ref;
    try {
      ref = ContentRef.parse(contentRef);
      if (!ref.isBlock()) return false;
      ref.requireBlockId();
    } catch (IllegalArgumentException invalid) {
      return false;
    }
    return latestPublishedVersion.map(version -> hasApproval(version, verdicts)).orElse(false);
  }

  private static boolean hasApproval(String contentVersion, List<ReviewVerdict> verdicts) {
    return verdicts.stream().anyMatch(v -> contentVersion.equals(v.contentVersion()) && "approve".equals(v.outcome()));
  }

  private static GateResult ordered(Set<String> failed) {
    List<String> orderedFailures = EXIT_CRITERIA.stream().filter(failed::contains).toList();
    return new GateResult(orderedFailures.isEmpty(), orderedFailures);
  }
}
