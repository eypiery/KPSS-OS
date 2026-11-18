package dev.kpssos.platform.learning.domain.mapping;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

/**
 * W7-D2 — the pure topic re-key planner (WAVE7_EXECUTION_BRIEF §4 W7-D2; T9, T22).
 *
 * <p>Every input row gets exactly one {@link RekeyEntry}, so the sum of input refs equals the sum over classes. Routing:
 * a study session, wrong answer or topic-progress row through its own {@code topic_id}; a {@code konu} SR item through
 * its {@code topic_id} (NULL → {@code QUARANTINE_INVALID_SR_ITEM}); a {@code yanlis} SR item through its wrong answer's
 * topic (NULL {@code wrong_answer_id} → {@code QUARANTINE_INVALID_SR_ITEM}, a wrong answer the learner does not have →
 * {@code QUARANTINE_UNKNOWN_REF}); any other raw {@code ref_type} → {@code QUARANTINE_INVALID_SR_ITEM} in dataset
 * {@code SR_UNKNOWN_REF_TYPE}. A routed topic is classified by the mapping shape: {@code MAPPED} to n &gt; 1 concepts →
 * {@code SPLIT_1_N}; to one concept whose fan-in has more than one topic → {@code MERGE_N_1}; otherwise
 * {@code REKEY_1_1}; {@code NEEDS_CONCEPT} → {@code BLOCKED_NEEDS_CONCEPT}; anything else, or a topic absent from the
 * mapping ({@code UNKNOWN_TOPIC_KEY}), → {@code QUARANTINE_UNKNOWN_REF}. Item state (status, step, date) is not the
 * planner's concern; the SR merge marks such items {@code UNREPRESENTABLE}.
 *
 * <p>The output is independent of input order. Duplicate rows (same dataset, learner and legacy ref) are a caller bug
 * and fail closed.
 */
public final class TopicRekeyPlanner {

  private static final String KONU = "konu";
  private static final String YANLIS = "yanlis";

  private static final Comparator<RekeyEntry> ENTRY_ORDER =
      Comparator.comparing(RekeyEntry::dataset)
          .thenComparing(e -> e.userId().toString())
          .thenComparing(RekeyEntry::legacyRef);

  public TopicRekeyPlan plan(TopicRekeyInput input) {
    Objects.requireNonNull(input, "input");
    MappingShape mapping = input.mapping();
    List<RekeyEntry> entries = new ArrayList<>();
    Set<String> seen = new HashSet<>();

    for (LegacyTopicRow row : input.studySessions()) {
      entries.add(routeTopic(RekeyDataset.STUDY_SESSIONS, row.userId(), row.legacyRef(), row.subjectId(), row.topicKey(), mapping, seen));
    }
    Map<String, LegacyTopicRow> wrongAnswers = new HashMap<>();
    for (LegacyTopicRow row : input.wrongAnswers()) {
      wrongAnswers.put(row.userId() + "\u0000" + row.legacyRef(), row);
      entries.add(routeTopic(RekeyDataset.WRONG_ANSWERS, row.userId(), row.legacyRef(), row.subjectId(), row.topicKey(), mapping, seen));
    }
    for (LegacyTopicRow row : input.topicProgress()) {
      entries.add(routeTopic(RekeyDataset.USER_TOPIC_PROGRESS, row.userId(), row.legacyRef(), row.subjectId(), row.topicKey(), mapping, seen));
    }
    for (LegacySrRef item : input.srItems()) {
      switch (item.refType()) {
        case KONU -> {
          if (item.topicId() == null) {
            entries.add(noted(RekeyDataset.SR_KONU, item, RekeyClass.QUARANTINE_INVALID_SR_ITEM, RekeyNote.KONU_WITHOUT_TOPIC, seen));
          } else {
            entries.add(routeTopic(RekeyDataset.SR_KONU, item.userId(), item.reviewItemId(), null, item.topicId(), mapping, seen));
          }
        }
        case YANLIS -> {
          if (item.wrongAnswerId() == null) {
            entries.add(noted(RekeyDataset.SR_YANLIS, item, RekeyClass.QUARANTINE_INVALID_SR_ITEM, RekeyNote.YANLIS_WITHOUT_WRONG_ANSWER, seen));
          } else {
            LegacyTopicRow wa = wrongAnswers.get(item.userId() + "\u0000" + item.wrongAnswerId());
            if (wa == null) {
              entries.add(noted(RekeyDataset.SR_YANLIS, item, RekeyClass.QUARANTINE_UNKNOWN_REF, RekeyNote.UNKNOWN_WRONG_ANSWER, seen));
            } else {
              entries.add(routeTopic(RekeyDataset.SR_YANLIS, item.userId(), item.reviewItemId(), wa.subjectId(), wa.topicKey(), mapping, seen));
            }
          }
        }
        default -> entries.add(
            noted(RekeyDataset.SR_UNKNOWN_REF_TYPE, item, RekeyClass.QUARANTINE_INVALID_SR_ITEM, RekeyNote.UNKNOWN_REF_TYPE, seen));
      }
    }
    entries.sort(ENTRY_ORDER);

    Map<RekeyDataset, Map<RekeyClass, Integer>> counts = new EnumMap<>(RekeyDataset.class);
    for (RekeyDataset d : RekeyDataset.values()) {
      Map<RekeyClass, Integer> perClass = new EnumMap<>(RekeyClass.class);
      for (RekeyClass c : RekeyClass.values()) perClass.put(c, 0);
      counts.put(d, perClass);
    }
    for (RekeyEntry e : entries) counts.get(e.dataset()).merge(e.rekeyClass(), 1, Integer::sum);
    Map<RekeyDataset, Map<RekeyClass, Integer>> frozen = new EnumMap<>(RekeyDataset.class);
    counts.forEach((d, m) -> frozen.put(d, Map.copyOf(m)));

    return new TopicRekeyPlan(entries, frozen, mergeGroups(entries, mapping), subjectMismatches(entries, input, mapping));
  }

  private static RekeyEntry routeTopic(
      RekeyDataset dataset, UUID userId, String ref, String subjectId, String topicKey, MappingShape mapping, Set<String> seen) {
    claim(dataset, userId, ref, seen);
    if (topicKey == null) {
      return new RekeyEntry(dataset, userId, ref, null, RekeyClass.QUARANTINE_UNKNOWN_REF, List.of(), null, RekeyNote.MISSING_TOPIC_KEY, false);
    }
    TopicResolution r = mapping.resolutions().get(topicKey);
    if (r == null) {
      return new RekeyEntry(dataset, userId, ref, topicKey, RekeyClass.QUARANTINE_UNKNOWN_REF, List.of(),
          TopicResolutionOutcome.UNKNOWN_TOPIC_KEY, null, false);
    }
    boolean mismatch = subjectId != null && r.subjectKey() != null && !subjectId.equals(r.subjectKey());
    RekeyClass rekeyClass = switch (r.outcome()) {
      case MAPPED -> {
        if (r.conceptIds().size() > 1) yield RekeyClass.SPLIT_1_N;
        yield mapping.fanIn().get(r.conceptIds().get(0)).size() > 1 ? RekeyClass.MERGE_N_1 : RekeyClass.REKEY_1_1;
      }
      case NEEDS_CONCEPT -> RekeyClass.BLOCKED_NEEDS_CONCEPT;
      default -> RekeyClass.QUARANTINE_UNKNOWN_REF;
    };
    return new RekeyEntry(dataset, userId, ref, topicKey, rekeyClass, r.conceptIds(), r.outcome(), null, mismatch);
  }

  private static RekeyEntry noted(RekeyDataset dataset, LegacySrRef item, RekeyClass rekeyClass, RekeyNote note, Set<String> seen) {
    claim(dataset, item.userId(), item.reviewItemId(), seen);
    return new RekeyEntry(dataset, item.userId(), item.reviewItemId(), null, rekeyClass, List.of(), null, note, false);
  }

  private static void claim(RekeyDataset dataset, UUID userId, String ref, Set<String> seen) {
    // the SR datasets share one id space (sr_items.id)
    String space = dataset.name().startsWith("SR_") ? "SR" : dataset.name();
    if (!seen.add(space + "\u0000" + userId + "\u0000" + ref)) {
      throw new IllegalArgumentException("row listed twice: " + dataset + " " + ref);
    }
  }

  private static List<MergeGroup> mergeGroups(List<RekeyEntry> entries, MappingShape mapping) {
    // (dataset, user, concept) -> refs / topics, for every mapped row targeting a concept whose fan-in has > 1 topic
    Map<String, TreeSet<String>> refs = new TreeMap<>();
    Map<String, TreeSet<String>> topics = new TreeMap<>();
    Map<String, Object[]> keys = new HashMap<>();
    for (RekeyEntry e : entries) {
      if (e.outcome() != TopicResolutionOutcome.MAPPED) continue;
      for (UUID concept : e.conceptIds()) {
        if (mapping.fanIn().get(concept).size() < 2) continue;
        String k = e.dataset().ordinal() + "\u0000" + e.userId() + "\u0000" + concept;
        keys.put(k, new Object[] {e.dataset(), e.userId(), concept});
        refs.computeIfAbsent(k, x -> new TreeSet<>()).add(e.legacyRef());
        topics.computeIfAbsent(k, x -> new TreeSet<>()).add(e.topicKey());
      }
    }
    List<MergeGroup> groups = new ArrayList<>();
    for (Map.Entry<String, TreeSet<String>> g : refs.entrySet()) {
      Object[] k = keys.get(g.getKey());
      UUID concept = (UUID) k[2];
      groups.add(new MergeGroup((RekeyDataset) k[0], (UUID) k[1], concept, new ArrayList<>(g.getValue()),
          new ArrayList<>(topics.get(g.getKey())), mapping.fanIn().get(concept)));
    }
    groups.sort(Comparator.comparing(MergeGroup::dataset)
        .thenComparing(g -> g.userId().toString())
        .thenComparing(g -> g.conceptId().toString()));
    return groups;
  }

  private static List<SubjectMismatch> subjectMismatches(List<RekeyEntry> entries, TopicRekeyInput input, MappingShape mapping) {
    Map<String, String> subjectOf = new HashMap<>();
    for (LegacyTopicRow row : input.studySessions()) subjectOf.put(RekeyDataset.STUDY_SESSIONS + ":" + row.userId() + ":" + row.legacyRef(), row.subjectId());
    Map<String, LegacyTopicRow> was = new HashMap<>();
    for (LegacyTopicRow row : input.wrongAnswers()) {
      subjectOf.put(RekeyDataset.WRONG_ANSWERS + ":" + row.userId() + ":" + row.legacyRef(), row.subjectId());
      was.put(row.userId() + "\u0000" + row.legacyRef(), row);
    }
    for (LegacySrRef item : input.srItems()) {
      if (YANLIS.equals(item.refType()) && item.wrongAnswerId() != null) {
        LegacyTopicRow wa = was.get(item.userId() + "\u0000" + item.wrongAnswerId());
        if (wa != null) subjectOf.put(RekeyDataset.SR_YANLIS + ":" + item.userId() + ":" + item.reviewItemId(), wa.subjectId());
      }
    }
    Map<String, TreeSet<String>> observed = new TreeMap<>();
    Map<String, TreeSet<String>> refs = new TreeMap<>();
    for (RekeyEntry e : entries) {
      if (!e.subjectMismatch()) continue;
      observed.computeIfAbsent(e.topicKey(), t -> new TreeSet<>())
          .add(subjectOf.get(e.dataset() + ":" + e.userId() + ":" + e.legacyRef()));
      refs.computeIfAbsent(e.topicKey(), t -> new TreeSet<>()).add(e.dataset() + ":" + e.legacyRef());
    }
    List<SubjectMismatch> out = new ArrayList<>();
    for (Map.Entry<String, TreeSet<String>> m : observed.entrySet()) {
      out.add(new SubjectMismatch(m.getKey(), mapping.resolutions().get(m.getKey()).subjectKey(),
          new ArrayList<>(m.getValue()), new ArrayList<>(refs.get(m.getKey()))));
    }
    return out;
  }
}
