package dev.kpssos.platform.assessment.domain.history;

import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord.SubjectLine;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord.TopicLine;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The per-record canonical form and hash of a historical result (Wave 9 W9-D; WAVE9_EXECUTION_BRIEF T7): {@code
 * sha256(JCS(record))}, RFC 8785, UTF-8, lowercase hex — computed in Java from the Assessment store, and independently in
 * TS from the baseline pages (W9-L's oracle, W9-R). Both must agree byte for byte.
 *
 * <p>Encodings (T7):
 *
 * <ul>
 *   <li>{@code id}, {@code userId}: lowercase canonical UUID strings;
 *   <li>{@code date}: {@code YYYY-MM-DD};
 *   <li>{@code name}, {@code type}: verbatim strings; {@code publisher}, {@code note}: verbatim string or JSON {@code
 *       null}, {@code ""} kept;
 *   <li>{@code durationMin}: integer or {@code null}; {@code totalQuestions}: integer;
 *   <li>{@code createdAt}, {@code updatedAt}: RFC 3339 UTC with exactly 6 fraction digits and {@code Z};
 *   <li>{@code subjects[]} sorted by {@code subjectId} (ordinal UTF-16), each {@code {subjectId, correct, wrong, blank,
 *       net}} with {@code net} a string with exactly two fraction digits ({@code BigDecimal.setScale(2).toPlainString()});
 *   <li>{@code topics[]} sorted by {@code topicId}, each {@code {topicId, correctCount, wrongCount, blankCount}}; {@code
 *       []} when none.
 * </ul>
 */
public final class HistoricalResultCanonical {

  /** Always 6 fraction digits, UTC, {@code Z} (never the variable-length {@code Instant.toString()}). */
  private static final DateTimeFormatter TIMESTAMP = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSSSSS'Z'").withZone(ZoneOffset.UTC);

  private HistoricalResultCanonical() {}

  /** The RFC 8785 canonical JSON of {@code record}. */
  public static String canonicalJson(HistoricalResultRecord record) {
    return CanonicalJson.write(members(record));
  }

  /** {@code sha256(JCS(record))}, lowercase hex. */
  public static String hash(HistoricalResultRecord record) {
    return CanonicalJson.sha256Hex(members(record));
  }

  /** The T7 timestamp encoding of {@code instant}. */
  public static String timestamp(Instant instant) {
    if (instant.getNano() % 1_000 != 0) {
      throw new IllegalArgumentException("timestamp has sub-microsecond precision");
    }
    return TIMESTAMP.format(instant);
  }

  private static Map<String, Object> members(HistoricalResultRecord r) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("id", r.id().toString());
    m.put("userId", r.userId().toString());
    m.put("date", r.date().toString());
    m.put("name", r.name());
    m.put("publisher", r.publisher());
    m.put("note", r.note());
    m.put("type", r.type());
    m.put("durationMin", r.durationMin());
    m.put("totalQuestions", r.totalQuestions());
    m.put("createdAt", timestamp(r.createdAt()));
    m.put("updatedAt", timestamp(r.updatedAt()));

    List<SubjectLine> subjects = new ArrayList<>(r.subjects());
    subjects.sort(Comparator.comparing(SubjectLine::subjectId));
    List<Map<String, Object>> subjectMembers = new ArrayList<>(subjects.size());
    for (SubjectLine s : subjects) {
      Map<String, Object> sm = new LinkedHashMap<>();
      sm.put("subjectId", s.subjectId());
      sm.put("correct", s.correct());
      sm.put("wrong", s.wrong());
      sm.put("blank", s.blank());
      sm.put("net", s.net().setScale(2).toPlainString());
      subjectMembers.add(sm);
    }
    m.put("subjects", subjectMembers);

    List<TopicLine> topics = new ArrayList<>(r.topics());
    topics.sort(Comparator.comparing(TopicLine::topicId));
    List<Map<String, Object>> topicMembers = new ArrayList<>(topics.size());
    for (TopicLine t : topics) {
      Map<String, Object> tm = new LinkedHashMap<>();
      tm.put("topicId", t.topicId());
      tm.put("correctCount", t.correctCount());
      tm.put("wrongCount", t.wrongCount());
      tm.put("blankCount", t.blankCount());
      topicMembers.add(tm);
    }
    m.put("topics", topicMembers);
    return m;
  }
}
