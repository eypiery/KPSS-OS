package dev.kpssos.platform.learning.domain.sr;

import dev.kpssos.platform.learning.domain.mapping.TopicResolution;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

/**
 * W7-D2 — SR merge policy {@value #POLICY_ID} (WAVE7_EXECUTION_BRIEF D-W7-8, D-W7-9; §4 W7-D2).
 *
 * <p><b>Grouping.</b> Each legacy item is resolved to concepts: a {@code konu} item through its own {@code topic_id}, a
 * {@code yanlis} item through its wrong answer's {@code topic_id} (the item's own {@code topic_id} is ignored), any other
 * {@code ref_type} (empty included) to none. Items are grouped by {@code (userId, conceptId)}; a topic mapped to n
 * concepts feeds all n groups (one audit each). An item for which no concept can be determined belongs to no audit
 * (V019 keys {@code sr_merge_audit} by a NOT NULL {@code concept_id}); it is reported once as an {@link SrMergeUnmapped}
 * quarantine entry with its raw {@code ref_type} and reason ({@code learning_unmapped}, D-W7-12).
 *
 * <p><b>Per concept.</b> A contributor with an unknown {@code status}, an off-ladder step or a date token that is not a
 * representable date is {@code UNREPRESENTABLE} (T22: never an exception). Of the remaining contributors:
 *
 * <ul>
 *   <li>any {@code aktif} → one {@code ACTIVE} state anchored at the earliest {@code nextReviewDate} (ties: lower step,
 *       then lowest {@code reviewItemId} text); other {@code aktif} contributors {@code FOLDED}; {@code kalici} /
 *       {@code donduruldu} {@code HISTORICAL}; {@code lapseCount} = max over the {@code aktif} contributors;
 *   <li>else any {@code kalici} → {@code GRADUATED} (step 30, no due date); the first {@code kalici} in the same order is
 *       the anchor, the others {@code FOLDED}, {@code donduruldu} {@code HISTORICAL}; {@code lapseCount} = max over the
 *       {@code kalici} contributors;
 *   <li>else any {@code donduruldu} → {@code HISTORICAL_ONLY} (no step, no due date), all {@code HISTORICAL};
 *       {@code lapseCount} = max over them;
 *   <li>else (all {@code UNREPRESENTABLE}) → no state, audit {@code NO_STATE}.
 * </ul>
 *
 * <p>Under this rule the concept due set equals the mapped projection of the representable {@code aktif} legacy due set
 * for every date D (the anchor is the earliest due contributor), which is why D-W7-8 chose it. Real-data execution
 * needs {@code W7-HUM-SR-MERGE-SIGNOFF}.
 */
public final class EarliestDueAnchorMergePolicyV1 implements SrMergePolicy {

  public static final String POLICY_ID = "sr-merge-v1-earliest-due-anchor";

  private static final Comparator<Classified> ANCHOR_ORDER =
      Comparator.comparing((Classified c) -> c.due)
          .thenComparingInt(c -> c.item.currentStep())
          .thenComparing(c -> c.item.reviewItemId());

  @Override
  public String policyId() {
    return POLICY_ID;
  }

  @Override
  public SrMergeResult merge(SrMergeInput input) {
    Objects.requireNonNull(input, "input");
    Map<String, LegacyWrongAnswerTopic> wrongAnswers = new HashMap<>();
    for (LegacyWrongAnswerTopic wa : input.wrongAnswers()) {
      if (wrongAnswers.put(key(wa.userId(), wa.wrongAnswerId()), wa) != null) {
        throw new IllegalArgumentException("wrong answer listed twice: " + wa.wrongAnswerId());
      }
    }

    // userId text -> conceptId text -> contributors; items that route to no concept
    Map<String, Map<String, List<LegacySrItem>>> byConcept = new TreeMap<>();
    List<SrMergeUnmapped> unmapped = new ArrayList<>();
    Map<String, UUID> users = new HashMap<>();
    Map<String, UUID> concepts = new HashMap<>();
    Set<String> seenItems = new HashSet<>();

    for (LegacySrItem item : input.items()) {
      if (!seenItems.add(key(item.userId(), item.reviewItemId()))) {
        throw new IllegalArgumentException("sr item listed twice: " + item.reviewItemId());
      }
      String user = item.userId().toString();
      users.put(user, item.userId());
      Resolution r = resolve(item, wrongAnswers, input.topicResolutions());
      if (r.reason != null) {
        unmapped.add(new SrMergeUnmapped(item.userId(), item.reviewItemId(), item.refType(), r.reason));
        continue;
      }
      for (UUID conceptId : r.conceptIds) {
        concepts.put(conceptId.toString(), conceptId);
        byConcept
            .computeIfAbsent(user, u -> new TreeMap<>())
            .computeIfAbsent(conceptId.toString(), c -> new ArrayList<>())
            .add(item);
      }
    }

    List<GlobalSrStateDraft> states = new ArrayList<>();
    List<SrMergeAudit> audits = new ArrayList<>();
    for (Map.Entry<String, Map<String, List<LegacySrItem>>> perUser : byConcept.entrySet()) {
      UUID userId = users.get(perUser.getKey());
      for (Map.Entry<String, List<LegacySrItem>> e : perUser.getValue().entrySet()) {
        mergeConcept(new GlobalSrKey(userId, concepts.get(e.getKey())), e.getValue(), states, audits);
      }
    }
    states.sort(Comparator.comparing(GlobalSrStateDraft::key, GlobalSrKey.ORDER));
    audits.sort(SrMergeAudit.ORDER);
    unmapped.sort(SrMergeUnmapped.ORDER);
    return new SrMergeResult(states, audits, unmapped);
  }

  private void mergeConcept(
      GlobalSrKey key, List<LegacySrItem> items, List<GlobalSrStateDraft> states, List<SrMergeAudit> audits) {
    SrMergeAudit.Builder audit = SrMergeAudit.builder(key.userId(), key.conceptId(), POLICY_ID);
    List<Classified> aktif = new ArrayList<>();
    List<Classified> kalici = new ArrayList<>();
    List<Classified> donduruldu = new ArrayList<>();
    for (LegacySrItem item : items) {
      ContributorReason bad = unrepresentable(item);
      if (bad != null) {
        audit.contributor(item, ContributorDisposition.UNREPRESENTABLE, bad);
        continue;
      }
      Classified c = new Classified(item, LegacySrValues.parseDateToken(item.nextReviewDate()).orElseThrow());
      switch (item.status()) {
        case LegacySrValues.STATUS_AKTIF -> aktif.add(c);
        case LegacySrValues.STATUS_KALICI -> kalici.add(c);
        default -> donduruldu.add(c);
      }
    }

    GlobalSrStateDraft state;
    if (!aktif.isEmpty()) {
      Classified anchor = anchorAndFold(aktif, audit);
      historical(kalici, audit);
      historical(donduruldu, audit);
      state =
          new GlobalSrStateDraft(
              key, ScheduleStatus.ACTIVE, anchor.item.currentStep(), anchor.due, maxLapse(aktif), POLICY_ID);
    } else if (!kalici.isEmpty()) {
      anchorAndFold(kalici, audit);
      historical(donduruldu, audit);
      state =
          new GlobalSrStateDraft(
              key, ScheduleStatus.GRADUATED, LegacySrValues.GRADUATED_STEP, null, maxLapse(kalici), POLICY_ID);
    } else if (!donduruldu.isEmpty()) {
      historical(donduruldu, audit);
      state =
          new GlobalSrStateDraft(key, ScheduleStatus.HISTORICAL_ONLY, null, null, maxLapse(donduruldu), POLICY_ID);
    } else {
      state = null;
    }
    audit.outcome(state == null ? SrMergeOutcome.NO_STATE : SrMergeOutcome.of(state.scheduleStatus()));
    audits.add(audit.build());
    if (state != null) states.add(state);
  }

  private static Classified anchorAndFold(List<Classified> group, SrMergeAudit.Builder audit) {
    List<Classified> sorted = new ArrayList<>(group);
    sorted.sort(ANCHOR_ORDER);
    audit.contributor(sorted.get(0).item, ContributorDisposition.ANCHOR, null);
    for (int i = 1; i < sorted.size(); i++) {
      audit.contributor(sorted.get(i).item, ContributorDisposition.FOLDED, null);
    }
    return sorted.get(0);
  }

  private static void historical(List<Classified> group, SrMergeAudit.Builder audit) {
    for (Classified c : group) audit.contributor(c.item, ContributorDisposition.HISTORICAL, null);
  }

  private static int maxLapse(List<Classified> group) {
    int max = Integer.MIN_VALUE;
    for (Classified c : group) max = Math.max(max, c.item.lapseCount());
    return max;
  }

  /** The first T22 reason that makes the item's own state unrepresentable, or {@code null}. */
  static ContributorReason unrepresentable(LegacySrItem item) {
    if (!LegacySrValues.isKnownStatus(item.status())) return ContributorReason.UNKNOWN_STATUS;
    if (!LegacySrValues.isLadderStep(item.currentStep())) return ContributorReason.OFF_LADDER_STEP;
    if (LegacySrValues.parseDateToken(item.nextReviewDate()).isEmpty()) return ContributorReason.UNREPRESENTABLE_DATE;
    return null;
  }

  private static Resolution resolve(
      LegacySrItem item, Map<String, LegacyWrongAnswerTopic> wrongAnswers, Map<String, TopicResolution> topics) {
    String topic;
    switch (item.refType()) {
      case LegacySrValues.REF_TYPE_KONU -> {
        if (item.topicId() == null) return Resolution.unmapped(ContributorReason.KONU_WITHOUT_TOPIC);
        topic = item.topicId();
      }
      case LegacySrValues.REF_TYPE_YANLIS -> {
        if (item.wrongAnswerId() == null) return Resolution.unmapped(ContributorReason.YANLIS_WITHOUT_WRONG_ANSWER);
        LegacyWrongAnswerTopic wa = wrongAnswers.get(key(item.userId(), item.wrongAnswerId()));
        if (wa == null) return Resolution.unmapped(ContributorReason.UNKNOWN_WRONG_ANSWER);
        if (wa.topicId() == null) return Resolution.unmapped(ContributorReason.WRONG_ANSWER_WITHOUT_TOPIC);
        topic = wa.topicId();
      }
      default -> {
        return Resolution.unmapped(ContributorReason.UNKNOWN_REF_TYPE);
      }
    }
    TopicResolution r = topics.get(topic);
    if (r == null) return Resolution.unmapped(ContributorReason.TOPIC_UNKNOWN_KEY);
    if (!r.isMapped()) return Resolution.unmapped(ContributorReason.forTopicOutcome(r.outcome()));
    return new Resolution(r.conceptIds(), null);
  }

  private static String key(UUID userId, String ref) {
    return userId + "\u0000" + ref;
  }

  private record Resolution(List<UUID> conceptIds, ContributorReason reason) {
    static Resolution unmapped(ContributorReason reason) {
      return new Resolution(List.of(), reason);
    }
  }

  private record Classified(LegacySrItem item, LocalDate due) {}
}
