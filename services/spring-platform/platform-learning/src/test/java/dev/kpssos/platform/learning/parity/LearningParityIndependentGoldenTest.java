package dev.kpssos.platform.learning.parity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineRow;
import dev.kpssos.platform.learning.domain.glk.GlkContributor;
import dev.kpssos.platform.learning.domain.mapping.SyntheticMappingFixture;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRow;
import dev.kpssos.platform.learning.domain.sr.GlobalSrStateDraft;
import dev.kpssos.platform.learning.domain.sr.SrMergeAudit;
import dev.kpssos.platform.learning.domain.sr.SrMergeContributor;
import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.StreamWatermark;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.LearningDataset;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.SortedSet;
import java.util.TreeMap;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-K — the Java half of the independent recomputation check (WAVE7_EXECUTION_BRIEF §4 W7-K): {@link
 * ExpectedLearningState} over the fixture legacy pages ({@code /w7k/legacy-pages.json}, the {@code
 * progress.get-learning-baseline} v1 response shape) and T9 fixture (a) must reproduce {@code
 * /w7k/independent-recomputation.golden.json} byte for byte. The TypeScript half ({@code
 * src/test/w7-learning-reconciliation-independent.test.ts}) recomputes the same file from the same pages through the D1 /
 * D2 TS mirrors, reading the fan-in independently from the fixture file — never from this Java output.
 *
 * <p>Regenerate (a reviewed change only): run with {@code -Dw7k.writeGolden=<absolute path of the golden file>}.
 */
class LearningParityIndependentGoldenTest {

  static final String PAGES = "/w7k/legacy-pages.json";
  static final String GOLDEN = "/w7k/independent-recomputation.golden.json";
  static final LocalDate TODAY = LocalDate.of(2026, 11, 1);
  static final ObjectMapper JSON = new ObjectMapper();

  static String resource(String path) throws IOException {
    try (InputStream in = LearningParityIndependentGoldenTest.class.getResourceAsStream(path)) {
      if (in == null) throw new IllegalStateException("missing test resource " + path);
      return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
  }

  static String text(JsonNode n, String f) {
    return n.get(f).isNull() ? null : n.get(f).asText();
  }

  static UUID uuid(JsonNode n, String f) {
    return n.get(f).isNull() ? null : UUID.fromString(n.get(f).asText());
  }

  static Integer integer(JsonNode n, String f) {
    return n.get(f).isNull() ? null : n.get(f).asInt();
  }

  /** A raw tags value, nested sub-arrays and NULL elements kept (schema {@code LegacyTagsElement}, lossless). */
  static List<Object> tags(JsonNode array) {
    List<Object> out = new ArrayList<>();
    for (JsonNode t : array) out.add(t.isNull() ? null : t.isArray() ? tags(t) : t.textValue());
    return out;
  }

  /** Parses the contract-shaped page into the port records (the mapping {@code HttpProgressBaselineClient} performs). */
  static List<LearnerBaseline> parse(String json) throws IOException {
    List<LearnerBaseline> out = new ArrayList<>();
    for (JsonNode l : JSON.readTree(json).get("learners")) {
      JsonNode w = l.get("watermark");
      List<LearnerBaseline.StudySessionRow> ss = new ArrayList<>();
      for (JsonNode s : l.get("studySessions")) {
        ss.add(new LearnerBaseline.StudySessionRow(uuid(s, "studySessionId"), text(s, "date"), text(s, "subjectId"), text(s, "topicId"), uuid(s, "taskId"), s.get("questionCount").asInt(), s.get("correct").asInt(), s.get("wrong").asInt(), s.get("blank").asInt(), integer(s, "durationMin"), text(s, "source"), text(s, "createdAt")));
      }
      List<LearnerBaseline.WrongAnswerRow> wa = new ArrayList<>();
      for (JsonNode a : l.get("wrongAnswers")) {
        List<Object> tags = tags(a.get("tags"));
        wa.add(new LearnerBaseline.WrongAnswerRow(uuid(a, "wrongAnswerId"), text(a, "subjectId"), text(a, "topicId"), a.get("hasPhoto").asBoolean(), text(a, "source"), text(a, "difficulty"), text(a, "mistakeReason"), text(a, "correctReasoning"), tags, text(a, "status"), a.get("consecutiveCorrect").asInt(), uuid(a, "examId"), text(a, "createdAt"), text(a, "updatedAt")));
      }
      List<LearnerBaseline.SrItemRow> items = new ArrayList<>();
      for (JsonNode i : l.get("srItems")) {
        items.add(new LearnerBaseline.SrItemRow(uuid(i, "reviewItemId"), text(i, "refType"), text(i, "topicId"), uuid(i, "wrongAnswerId"), i.get("currentStep").asInt(), text(i, "nextReviewDate"), text(i, "status"), i.get("lapseCount").asInt(), text(i, "createdAt"), text(i, "updatedAt")));
      }
      List<LearnerBaseline.SrReviewRow> reviews = new ArrayList<>();
      for (JsonNode r : l.get("srReviews")) {
        reviews.add(new LearnerBaseline.SrReviewRow(uuid(r, "srReviewId"), uuid(r, "reviewItemId"), text(r, "reviewedAt"), text(r, "result"), r.get("stepBefore").asInt(), r.get("stepAfter").asInt()));
      }
      List<LearnerBaseline.TopicProgressRow> topics = new ArrayList<>();
      for (JsonNode t : l.get("topicProgress")) {
        topics.add(new LearnerBaseline.TopicProgressRow(text(t, "topicKey"), t.get("isCompleted").asBoolean(), t.get("masteryScore").asInt(), text(t, "masteryComponentsText"), text(t, "masteryCalculatedAt"), text(t, "createdAt")));
      }
      out.add(new LearnerBaseline(
          UUID.fromString(l.get("userId").asText()),
          new StreamWatermark(w.get("studySessionStream").asLong(), w.get("reviewItemStream").asLong(), w.get("learningFactStream").asLong()),
          ss, wa, items, reviews, topics));
    }
    return out;
  }

  /** The recomputation document (canonical JSON, W7-E writer, fixed key orders). */
  static String recompute() throws IOException {
    SyntheticConceptResolutionPort port = new SyntheticConceptResolutionPort(SyntheticMappingFixture.Variant.READY);
    List<Object> learners = new ArrayList<>();
    for (LearnerBaseline b : parse(resource(PAGES))) {
      LegacyLearnerExpectation e = ExpectedLearningState.compute(b, port, SyntheticConceptResolutionPort.CURRICULUM_VERSION_ID, TODAY);
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("userId", e.userId().toString());
      m.put("learningFactStream", e.learningFactStream());
      Map<String, Object> mirror = new LinkedHashMap<>();
      Map<String, Object> checksums = new LinkedHashMap<>();
      for (LearningDataset d : LearningDataset.values()) {
        mirror.put(d.dbValue(), new TreeMap<String, Object>(e.mirrorRows().get(d)));
        checksums.put(d.dbValue(), ParityDigests.datasetChecksum(e.mirrorRows().get(d)));
      }
      m.put("mirrorRows", mirror);
      m.put("datasetChecksums", checksums);
      m.put("reviewSequences", new TreeMap<String, Object>(e.reviewSequences()));
      Map<String, Object> evidence = new LinkedHashMap<>();
      for (EvidenceKind k : EvidenceKind.values()) evidence.put(k.dbValue(), new TreeMap<String, Object>(e.evidence().get(k)));
      m.put("evidence", evidence);
      m.put("completion", new TreeMap<String, Object>(e.completion()));
      Map<String, Object> mastery = new TreeMap<>();
      e.mastery().forEach((k, v) -> {
        Map<String, Object> x = new LinkedHashMap<>();
        x.put("score", v.score());
        x.put("componentsSha256", v.componentsSha256());
        x.put("calculated", v.calculated());
        mastery.put(k, x);
      });
      m.put("mastery", mastery);
      m.put("concept", concept(e.concept()));
      learners.add(m);
    }
    Map<String, Object> doc = new LinkedHashMap<>();
    doc.put("schema", "kpss.w7k.independent-recomputation.v1");
    doc.put("today", TODAY.toString());
    doc.put("mappingId", port.mappingId().toString());
    doc.put("learners", learners);
    return ParityDigests.json(doc) + "\n";
  }

  static Map<String, Object> concept(LegacyLearnerExpectation.Concept c) {
    Map<String, Object> m = new LinkedHashMap<>();
    if (c instanceof LegacyLearnerExpectation.Blocked b) {
      m.put("status", "BLOCKED_MAPPING:" + b.reason());
      return m;
    }
    if (c instanceof LegacyLearnerExpectation.NoMappedTopics) {
      m.put("status", "NO_MAPPED_TOPICS");
      return m;
    }
    LegacyLearnerExpectation.Ready r = (LegacyLearnerExpectation.Ready) c;
    m.put("status", "READY");
    m.put("ruleRejection", r.ruleRejection());
    List<Object> glk = new ArrayList<>();
    for (GlkBaselineRow g : r.glk()) {
      Map<String, Object> x = new LinkedHashMap<>();
      x.put("conceptId", g.conceptId().toString());
      x.put("masteryScore", g.masteryScore());
      List<Object> cs = new ArrayList<>();
      for (GlkContributor k : g.contributors()) {
        Map<String, Object> y = new LinkedHashMap<>();
        y.put("legacyTopicKey", k.legacyTopicKey());
        y.put("curriculumTopicId", k.curriculumTopicId().toString());
        y.put("computed", k.computed());
        y.put("contributorMasteryScore", k.contributorMasteryScore());
        y.put("fanOut", k.fanOut());
        cs.add(y);
      }
      x.put("contributors", cs);
      glk.add(x);
    }
    m.put("glk", glk);
    List<Object> progress = new ArrayList<>();
    for (PrepConceptProgressRow p : r.conceptProgress()) {
      Map<String, Object> x = new LinkedHashMap<>();
      x.put("conceptId", p.conceptId().toString());
      x.put("isCompleted", p.isCompleted());
      List<Object> ids = new ArrayList<>();
      for (UUID t : p.contributingTopicIds()) ids.add(t.toString());
      x.put("contributingTopicIds", ids);
      progress.add(x);
    }
    m.put("conceptProgress", progress);
    List<Object> states = new ArrayList<>();
    for (GlobalSrStateDraft s : r.srMerge().states()) {
      Map<String, Object> x = new LinkedHashMap<>();
      x.put("conceptId", s.key().conceptId().toString());
      x.put("scheduleStatus", s.scheduleStatus().name());
      x.put("currentStep", s.currentStep());
      x.put("nextReviewDate", s.nextReviewDate() == null ? null : s.nextReviewDate().toString());
      x.put("lapseCount", s.lapseCount());
      states.add(x);
    }
    m.put("srStates", states);
    List<Object> audits = new ArrayList<>();
    for (SrMergeAudit a : r.srMerge().audits()) {
      Map<String, Object> x = new LinkedHashMap<>();
      x.put("conceptId", a.conceptId().toString());
      x.put("outcome", a.outcome().name());
      x.put("anchorReviewItemId", a.anchorReviewItemId());
      List<Object> cs = new ArrayList<>();
      for (SrMergeContributor k : a.contributors()) {
        Map<String, Object> y = new LinkedHashMap<>();
        y.put("reviewItemId", k.reviewItemId());
        y.put("refType", k.refType());
        y.put("disposition", k.disposition().name());
        cs.add(y);
      }
      x.put("contributors", cs);
      audits.add(x);
    }
    m.put("srAudits", audits);
    Map<String, Object> due = new LinkedHashMap<>();
    for (Map.Entry<LocalDate, SortedSet<UUID>> d : r.legacyDueSets().entrySet()) {
      List<Object> ids = new ArrayList<>();
      for (UUID id : d.getValue()) ids.add(id.toString());
      due.put(d.getKey().toString(), ids);
    }
    m.put("dueSets", due);
    return m;
  }

  @Test
  void the_java_recomputation_equals_the_shared_golden() throws IOException {
    String actual = recompute();
    String target = System.getProperty("w7k.writeGolden");
    if (target != null && !target.isBlank()) {
      Files.writeString(Path.of(target), actual, StandardCharsets.UTF_8);
    }
    assertThat(actual).isEqualTo(resource(GOLDEN));
  }

  @Test
  void the_golden_exercises_every_shape() throws IOException {
    String golden = resource(GOLDEN);
    assertThat(golden)
        .contains("\"status\":\"READY\"")
        .contains("\"status\":\"NO_MAPPED_TOPICS\"")
        .contains("\"disposition\":\"UNREPRESENTABLE\"")
        .contains("\"scheduleStatus\":\"ACTIVE\"")
        .contains("\"scheduleStatus\":\"GRADUATED\"")
        .contains("\"computed\":false")
        .contains("\"fanOut\":3");
  }
}
