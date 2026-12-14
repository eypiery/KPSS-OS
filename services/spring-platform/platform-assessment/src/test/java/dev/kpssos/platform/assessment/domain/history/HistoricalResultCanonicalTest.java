package dev.kpssos.platform.assessment.domain.history;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.assessment.domain.W9dFixtures;
import dev.kpssos.platform.assessment.domain.W9dFixtures.SeedExam;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord.SubjectLine;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord.TopicLine;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W9-D {@code HistoricalResultCanonicalTest} (WAVE9 §4 W9-D, T7, DEV_READY(9) item 5): over W9-L's frozen seed every Java
 * canonical form and hash equals W9-L's independent TS oracle ({@code w9-historical-record-hashes.v1.json}); the hash is
 * stable under row order and changes on any field.
 */
class HistoricalResultCanonicalTest {

  @Test
  void everyJavaHashOverTheSeedEqualsTheFrozenTsOracle() {
    JsonNode frozen = W9dFixtures.read(W9dFixtures.RECORD_HASHES);
    assertThat(frozen.path("format").asText()).isEqualTo("kpss-w9-historical-record-hashes/v1");
    Map<String, JsonNode> expected = new HashMap<>();
    for (JsonNode r : frozen.path("records")) expected.put(r.path("id").asText(), r);

    List<SeedExam> live = W9dFixtures.liveSeedExams();
    assertThat(live).hasSize(frozen.path("recordCount").intValue());
    assertThat(live).extracting(s -> s.record().id().toString()).containsExactlyInAnyOrderElementsOf(expected.keySet());

    for (SeedExam s : live) {
      JsonNode e = expected.get(s.record().id().toString());
      assertThat(s.record().userId().toString()).isEqualTo(e.path("userId").asText());
      assertThat(HistoricalResultCanonical.canonicalJson(s.record())).as("canonical %s", s.record().id()).isEqualTo(e.path("canonical").asText());
      assertThat(HistoricalResultCanonical.hash(s.record())).as("hash %s", s.record().id()).isEqualTo(e.path("sha256").asText());
    }
  }

  @Test
  void theSeedCoversTheT7EdgeCases() {
    List<HistoricalResultRecord> records = W9dFixtures.liveSeedExams().stream().map(SeedExam::record).toList();
    assertThat(records).anyMatch(r -> r.publisher() == null).anyMatch(r -> "".equals(r.publisher()));
    assertThat(records).anyMatch(r -> r.note() == null).anyMatch(r -> "".equals(r.note()));
    assertThat(records).anyMatch(r -> r.durationMin() == null);
    assertThat(records).anyMatch(r -> r.createdAt().getNano() % 1_000_000 != 0); // microsecond timestamps
    assertThat(records).anyMatch(r -> !r.topics().isEmpty());
    assertThat(records).anyMatch(r -> r.subjects().stream().anyMatch(s -> s.net().signum() < 0));
    assertThat(records).anyMatch(r -> r.name().contains("O\u0308")); // decomposed Ö kept verbatim
  }

  @Test
  void theHashIsStableUnderRowOrder() {
    for (SeedExam s : W9dFixtures.liveSeedExams()) {
      HistoricalResultRecord r = s.record();
      List<SubjectLine> subjects = new ArrayList<>(r.subjects());
      List<TopicLine> topics = new ArrayList<>(r.topics());
      Collections.reverse(subjects);
      Collections.reverse(topics);
      HistoricalResultRecord reordered = copy(r, r.note(), r.updatedAt(), subjects, topics);
      assertThat(HistoricalResultCanonical.hash(reordered)).isEqualTo(HistoricalResultCanonical.hash(r));
    }
  }

  @Test
  void theHashChangesOnAnyField() {
    HistoricalResultRecord base =
        W9dFixtures.liveSeedExams().stream()
            .map(SeedExam::record)
            .filter(r -> r.note() == null && r.subjects().stream().anyMatch(s -> s.net().compareTo(new BigDecimal("7.5")) == 0))
            .findFirst()
            .orElseGet(() -> W9dFixtures.liveSeedExams().get(0).record());
    String h = HistoricalResultCanonical.hash(base);

    // note: null -> "" (never folded)
    assertThat(HistoricalResultCanonical.hash(copy(base, base.note() == null ? "" : null, base.updatedAt(), base.subjects(), base.topics()))).isNotEqualTo(h);
    // a one-microsecond change in updatedAt
    assertThat(HistoricalResultCanonical.hash(copy(base, base.note(), base.updatedAt().plus(1, ChronoUnit.MICROS), base.subjects(), base.topics())))
        .isNotEqualTo(h);
    // net 7.50 -> 7.25 on one subject
    List<SubjectLine> changed = new ArrayList<>(base.subjects());
    SubjectLine first = changed.get(0);
    BigDecimal newNet = first.net().compareTo(new BigDecimal("7.50")) == 0 ? new BigDecimal("7.25") : first.net().subtract(new BigDecimal("0.25"));
    changed.set(0, new SubjectLine(first.subjectId(), first.correct(), first.wrong(), first.blank(), newNet));
    assertThat(HistoricalResultCanonical.hash(copy(base, base.note(), base.updatedAt(), changed, base.topics()))).isNotEqualTo(h);
    // a count, a topic, the name, the type, the date and the ids
    List<SubjectLine> moreBlank = new ArrayList<>(base.subjects());
    moreBlank.set(0, new SubjectLine(first.subjectId(), first.correct(), first.wrong(), first.blank() + 1, first.net()));
    assertThat(HistoricalResultCanonical.hash(copy(base, base.note(), base.updatedAt(), moreBlank, base.topics()))).isNotEqualTo(h);
    List<TopicLine> extraTopic = new ArrayList<>(base.topics());
    extraTopic.add(new TopicLine("9c000000-ffff-4000-8000-000000000000", 1, 0, 0));
    assertThat(HistoricalResultCanonical.hash(copy(base, base.note(), base.updatedAt(), base.subjects(), extraTopic))).isNotEqualTo(h);
    assertThat(
            HistoricalResultCanonical.hash(
                new HistoricalResultRecord(
                    base.id(), base.userId(), base.date(), base.name() + " ", base.publisher(), base.note(), base.type(), base.durationMin(),
                    base.totalQuestions(), base.createdAt(), base.updatedAt(), base.subjects(), base.topics())))
        .isNotEqualTo(h);
    assertThat(
            HistoricalResultCanonical.hash(
                new HistoricalResultRecord(
                    base.id(), UUID.randomUUID(), base.date(), base.name(), base.publisher(), base.note(), base.type(), base.durationMin(),
                    base.totalQuestions(), base.createdAt(), base.updatedAt(), base.subjects(), base.topics())))
        .isNotEqualTo(h);
    assertThat(
            HistoricalResultCanonical.hash(
                new HistoricalResultRecord(
                    base.id(), base.userId(), base.date().plusDays(1), base.name(), base.publisher(), base.note(), base.type(), base.durationMin(),
                    base.totalQuestions(), base.createdAt(), base.updatedAt(), base.subjects(), base.topics())))
        .isNotEqualTo(h);
  }

  @Test
  void timestampsAlwaysCarrySixFractionDigits() {
    assertThat(HistoricalResultCanonical.timestamp(Instant.parse("2026-09-07T12:00:00Z"))).isEqualTo("2026-09-07T12:00:00.000000Z");
    assertThat(HistoricalResultCanonical.timestamp(Instant.parse("2026-07-05T09:30:00.250125Z"))).isEqualTo("2026-07-05T09:30:00.250125Z");
    assertThatThrownBy(() -> HistoricalResultCanonical.timestamp(Instant.parse("2026-07-05T09:30:00.250125001Z")))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void defectsAreRefusedNeverDefaulted() {
    HistoricalResultRecord r = W9dFixtures.liveSeedExams().get(0).record();
    assertThatThrownBy(() -> copy(r, r.note(), Instant.parse("2026-07-05T09:30:00.000000001Z"), r.subjects(), r.topics()))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new SubjectLine("s", 1, 0, 0, new BigDecimal("1.125"))).isInstanceOf(IllegalArgumentException.class);
    List<SubjectLine> dup = new ArrayList<>(r.subjects());
    dup.add(r.subjects().get(0));
    assertThatThrownBy(() -> copy(r, r.note(), r.updatedAt(), dup, r.topics())).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(
            () ->
                new HistoricalResultRecord(
                    r.id(), r.userId(), r.date(), null, r.publisher(), r.note(), r.type(), r.durationMin(), r.totalQuestions(), r.createdAt(),
                    r.updatedAt(), r.subjects(), r.topics()))
        .isInstanceOf(NullPointerException.class);
  }

  @Test
  void canonicalJsonEscapesLikeJsonStringify() {
    assertThat(CanonicalJson.write(Map.of("b", "a\"\\\n\t\u0001é\u2028", "a", List.of(1, -2L), "c", Boolean.TRUE)))
        .isEqualTo("{\"a\":[1,-2],\"b\":\"a\\\"\\\\\\n\\t\\u0001é\u2028\",\"c\":true}");
    assertThat(CanonicalJson.write("\uD800x")).isEqualTo("\"\\ud800x\"");
    assertThat(CanonicalJson.write("\uD83D\uDE00")).isEqualTo("\"\uD83D\uDE00\"");
    assertThatThrownBy(() -> CanonicalJson.write(1.5)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> CanonicalJson.write(9_007_199_254_740_992L)).isInstanceOf(IllegalArgumentException.class);
  }

  private static HistoricalResultRecord copy(
      HistoricalResultRecord r, String note, Instant updatedAt, List<SubjectLine> subjects, List<TopicLine> topics) {
    return new HistoricalResultRecord(
        r.id(), r.userId(), r.date(), r.name(), r.publisher(), note, r.type(), r.durationMin(), r.totalQuestions(), r.createdAt(), updatedAt,
        subjects, topics);
  }
}
