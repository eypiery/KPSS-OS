package dev.kpssos.platform.questionbank.publication;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.CrossRuntimeNode;
import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning;
import dev.kpssos.platform.questionbank.baseline.BaselineImportResult;
import dev.kpssos.platform.questionbank.baseline.BaselineQuestionImporter;
import dev.kpssos.platform.questionbank.baseline.BaselineQuestionMapper;
import dev.kpssos.platform.questionbank.baseline.JsonStudyContentPoolSource;
import dev.kpssos.platform.questionbank.baseline.LegacyItemDisposition;
import dev.kpssos.platform.questionbank.baseline.LegacyItemMapRow;
import dev.kpssos.platform.questionbank.baseline.StudyContentPool;
import dev.kpssos.platform.questionbank.delivery.DeliveryOption;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionArtifact;
import dev.kpssos.platform.questionbank.derivation.PostgresPublishedQuestionVersionReader;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import dev.kpssos.platform.questionbank.domain.QuestionCanonicalJson;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * W6-Q (WAVE6_EXECUTION_BRIEF §4 "W6-Q", §1 C11(b)) — Question Bank PUBLICATION PARITY on real PostgreSQL 17. The QB has
 * no Core counterpart, so its parity target is the study-content pool content-api serves today, read LIVE from the real
 * {@code @kpss/study-content} package by the Node driver {@code w6-question-delivery-driver.ts} (step {@code pool}) —
 * never from the Spring side's own checked-in export, so the comparison is not self-referential.
 *
 * <p>The real baseline ({@code study-content-pool.rev-c46701e1.json}) is imported with {@link BaselineQuestionImporter}
 * as the runtime role; then, for every one of the 487 published versions, the {@link LearnerQuestionArtifact} (read
 * through the learner path only: the deriver here has an answer-key reader that fails if touched) is joined to its pool
 * item via {@code legacy_item_map} and its learner-visible fields — stem, option texts in stored order (the W5-N
 * deterministic order {@link BaselineQuestionMapper#optionOrder}; as a multiset exactly {@code correct + distractors}),
 * subject, difficulty (the pool has none, so {@code null}) — must equal the pool item. The 142 non-pool challenges and the
 * 4 shared-stem pairs must carry their W5-5 dispositions and reasons (pinned in {@code w6q/w5-5-baseline-dispositions.json}).
 *
 * <p>A finding names the legacy id, the field and the sha256 of both sides' canonical JSON: never question content. A
 * planted stem mutation yields exactly one finding (the comparison bites). The report (keys and hashes only) is written
 * to {@code target/w6q/qb-publication-parity.json}.
 *
 * <p>Needs Docker and {@code node} + the repository's {@code node_modules/tsx}; a missing prerequisite FAILS (T12).
 */
class QuestionBankPublicationParityIT {

  static final String DRIVER = "src/test/__tests__/cross-runtime/w6-question-delivery-driver.ts";
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Instant AT = Instant.parse("2026-11-13T03:00:00.123456Z");
  private static final String SHARED_STEM_PREFIX = "stem shared with ";

  /** The learner-visible fields of one live pool item (plus the answer the option multiset needs). */
  record PoolItem(String legacyId, QuestionSubject subject, String prompt, String correct, List<String> distractors) {

    PoolItem {
      distractors = List.copyOf(distractors);
    }

    /** The stored option order the W5-N import gives this item (depends on the legacy id, answer and distractors only). */
    List<String> storedOptionOrder() {
      return BaselineQuestionMapper.optionOrder(
          new StudyContentPool.Item(legacyId, subject, "parity", prompt, correct, distractors, "parity", "kural", "parity"));
    }

    PoolItem withPrompt(String newPrompt) {
      return new PoolItem(legacyId, subject, newPrompt, correct, distractors);
    }

    /** Never prints content. */
    @Override
    public String toString() {
      return "PoolItem[" + legacyId + "]";
    }
  }

  /** The live pool as the driver read it from {@code @kpss/study-content}. */
  record LivePool(String revision, Map<String, PoolItem> items, Map<String, String> nonPoolReasons) {}

  /** One parity difference: keys and hashes only, never content. */
  record Finding(String legacyId, String field, String expectedSha256, String actualSha256) {

    @Override
    public String toString() {
      return legacyId + " " + field + " expected=" + expectedSha256 + " actual=" + actualSha256;
    }
  }

  // ---------------------------------------------------------------------------------------------------------------------
  // the comparison (pure)
  // ---------------------------------------------------------------------------------------------------------------------

  static String hash(Object canonicalValue) {
    return QuestionCanonicalJson.sha256Hex(QuestionCanonicalJson.write(canonicalValue));
  }

  private static void field(List<Finding> out, String legacyId, String field, Object expected, Object actual) {
    if (!Objects.equals(expected, actual)) out.add(new Finding(legacyId, field, hash(expected), hash(actual)));
  }

  /**
   * Every difference between the live pool and the published Question Bank state of its revision: the {@code
   * legacy_item_map} rows and the learner artifact each mapped version resolves to.
   */
  static List<Finding> compare(
      Map<String, PoolItem> expected,
      Map<String, String> nonPoolReasons,
      List<LegacyItemMapRow> rows,
      Function<UUID, Optional<LearnerQuestionArtifact>> artifacts) {
    List<Finding> findings = new ArrayList<>();
    Map<String, LegacyItemMapRow> byId = new HashMap<>();
    for (LegacyItemMapRow r : rows) byId.put(r.legacyItemId(), r);

    for (PoolItem item : new TreeMap<>(expected).values()) {
      String id = item.legacyId();
      LegacyItemMapRow row = byId.get(id);
      if (row == null) {
        findings.add(new Finding(id, "legacy_item_map.row", hash(id), hash(null)));
        continue;
      }
      field(findings, id, "legacy_item_map.disposition", LegacyItemDisposition.QUESTION_VERSION.name(), row.disposition().name());
      UUID expectedVersion = QuestionBankIdentity.questionVersionId(QuestionBankIdentity.legacyItemQuestionId(id), 1);
      field(findings, id, "legacy_item_map.questionVersionId", expectedVersion.toString(), row.questionVersionId() == null ? null : row.questionVersionId().toString());
      if (row.questionVersionId() == null) continue;
      Optional<LearnerQuestionArtifact> found = artifacts.apply(row.questionVersionId());
      if (found.isEmpty()) {
        findings.add(new Finding(id, "learner_artifact", hash(row.questionVersionId().toString()), hash(null)));
        continue;
      }
      LearnerQuestionArtifact a = found.get();
      List<String> texts = a.options().stream().map(DeliveryOption::text).toList();
      List<String> expectedSet = new ArrayList<>(item.distractors());
      expectedSet.add(item.correct());
      field(findings, id, "stem", item.prompt(), a.stem());
      field(findings, id, "options.storedOrder", item.storedOptionOrder(), texts);
      field(findings, id, "options.multiset", expectedSet.stream().sorted().toList(), texts.stream().sorted().toList());
      field(findings, id, "subject", item.subject().wire(), a.subject().wire());
      field(findings, id, "difficulty", null, a.difficulty() == null ? null : a.difficulty().wire());
      field(findings, id, "releasedRationale", null, a.releasedRationale());
    }
    for (Map.Entry<String, String> c : new TreeMap<>(nonPoolReasons).entrySet()) {
      LegacyItemMapRow row = byId.get(c.getKey());
      if (row == null) {
        findings.add(new Finding(c.getKey(), "nonPool.row", hash(c.getKey()), hash(null)));
        continue;
      }
      field(findings, c.getKey(), "nonPool.disposition", LegacyItemDisposition.NOT_IMPORTED.name(), row.disposition().name());
      field(findings, c.getKey(), "nonPool.reason", c.getValue(), row.reason());
    }
    for (LegacyItemMapRow r : rows) {
      if (!expected.containsKey(r.legacyItemId()) && !nonPoolReasons.containsKey(r.legacyItemId())) {
        findings.add(new Finding(r.legacyItemId(), "unexpected.row", hash(null), hash(r.disposition().name())));
      }
    }
    return findings;
  }

  // ---------------------------------------------------------------------------------------------------------------------
  // inputs
  // ---------------------------------------------------------------------------------------------------------------------

  static LivePool livePool() {
    JsonNode result = CrossRuntimeNode.runOnce(DRIVER, "pool", "{}", Duration.ofMinutes(3));
    Map<String, PoolItem> items = new LinkedHashMap<>();
    for (JsonNode i : result.get("items")) {
      List<String> distractors = new ArrayList<>();
      i.get("distractors").forEach(d -> distractors.add(d.asText()));
      PoolItem item =
          new PoolItem(
              i.get("legacyId").asText(),
              QuestionSubject.fromWire(i.get("subject").asText()),
              i.get("prompt").asText(),
              i.get("correct").asText(),
              distractors);
      assertThat(items.put(item.legacyId(), item)).as("live pool legacy ids are unique").isNull();
    }
    Map<String, String> nonPool = new LinkedHashMap<>();
    for (JsonNode c : result.get("nonPoolChallenges")) nonPool.put(c.get("legacyId").asText(), c.get("reason").asText());
    return new LivePool(result.get("revision").asText(), items, nonPool);
  }

  static JsonNode dispositionsPin() {
    try (InputStream in = QuestionBankPublicationParityIT.class.getResourceAsStream("/w6q/w5-5-baseline-dispositions.json")) {
      assertThat(in).as("w6q/w5-5-baseline-dispositions.json on the test classpath").isNotNull();
      return JSON.readTree(in);
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }

  /** legacy id → sha256 of the item's learner-visible tuple (content never leaves as text). */
  private static Map<String, String> tupleHashes(Map<String, PoolItem> items) {
    Map<String, String> m = new TreeMap<>();
    for (PoolItem i : items.values()) {
      Map<String, Object> tuple = new LinkedHashMap<>();
      tuple.put("subject", i.subject().wire());
      tuple.put("prompt", i.prompt());
      tuple.put("correct", i.correct());
      tuple.put("distractors", i.distractors());
      m.put(i.legacyId(), hash(tuple));
    }
    return m;
  }

  private static Map<String, PoolItem> fromCheckedInExport(StudyContentPool pool) {
    Map<String, PoolItem> m = new LinkedHashMap<>();
    for (StudyContentPool.Item i : pool.items()) m.put(i.legacyId(), new PoolItem(i.legacyId(), i.subject(), i.prompt(), i.correct(), i.distractors()));
    return m;
  }

  private static void writeReport(Map<String, Object> report) throws IOException {
    Path dir = Path.of("target", "w6q");
    Files.createDirectories(dir);
    Files.writeString(dir.resolve("qb-publication-parity.json"), JSON.copy().enable(SerializationFeature.INDENT_OUTPUT).writeValueAsString(report));
  }

  // ---------------------------------------------------------------------------------------------------------------------

  @Test
  void the487PublishedVersionsMatchTheLivePoolWithZeroFindingsAndAPlantedStemMutationIsFound() throws Exception {
    LivePool live = livePool();
    JsonNode pin = dispositionsPin();
    StudyContentPool checkedIn = JsonStudyContentPoolSource.current().load();

    // the import input IS the pool content-api serves: same revision, same items, same non-pool reasons
    assertThat(live.revision()).isEqualTo(pin.get("revision").asText()).isEqualTo(checkedIn.revision());
    assertThat(tupleHashes(fromCheckedInExport(checkedIn))).as("checked-in export ≡ live @kpss/study-content pool").isEqualTo(tupleHashes(live.items()));
    Map<String, String> checkedInNonPool = new TreeMap<>();
    checkedIn.nonPoolChallenges().forEach(c -> checkedInNonPool.put(c.legacyId(), c.reason()));
    assertThat(checkedInNonPool).isEqualTo(new TreeMap<>(live.nonPoolReasons()));
    assertThat(live.items()).hasSize(pin.get("poolItems").asInt());
    assertThat(live.nonPoolReasons()).hasSize(pin.get("nonPoolChallenges").asInt());

    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated(); ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      BaselineImportResult imported =
          new BaselineQuestionImporter(runtime.dataSource(), new OutboxStore(runtime.jdbc(), JSON), Clock.fixed(AT, ZoneOffset.UTC))
              .importFrom(JsonStudyContentPoolSource.current());
      assertThat(imported.revision()).isEqualTo(live.revision());
      assertThat(imported.versionsInserted()).isEqualTo(487);

      List<LegacyItemMapRow> rows =
          new BaselineQuestionImporter(runtime.dataSource(), new OutboxStore(runtime.jdbc(), JSON), Clock.fixed(AT, ZoneOffset.UTC))
              .mapRows(live.revision());
      // the learner path only: an answer-key reader that fails if the parity ever touches the secure plane
      QuestionArtifactDeriver learnerOnly =
          new QuestionArtifactDeriver(
              new PostgresPublishedQuestionVersionReader(runtime, JSON),
              id -> {
                throw new AssertionError("the learner parity never reads the answer key");
              });
      Map<UUID, LearnerQuestionArtifact> artifacts = new HashMap<>();
      for (LegacyItemMapRow r : rows) {
        if (r.questionVersionId() != null) learnerOnly.learnerArtifact(r.questionVersionId()).ifPresent(a -> artifacts.put(a.questionVersionId(), a));
      }
      Function<UUID, Optional<LearnerQuestionArtifact>> lookup = id -> Optional.ofNullable(artifacts.get(id));

      // 487/487 parity, 0 findings
      List<Finding> findings = compare(live.items(), live.nonPoolReasons(), rows, lookup);
      assertThat(findings).as("QB publication parity findings (keys and hashes only)").isEmpty();
      assertThat(artifacts).hasSize(487);
      assertThat(rows).hasSize(487 + 142);

      // per subject 116/157/105/109/0, from the published artifacts themselves
      Map<QuestionSubject, Integer> bySubject = new EnumMap<>(QuestionSubject.class);
      for (QuestionSubject s : QuestionSubject.values()) bySubject.put(s, 0);
      artifacts.values().forEach(a -> bySubject.merge(a.subject(), 1, Integer::sum));
      Map<String, Integer> bySubjectWire = new TreeMap<>();
      bySubject.forEach((s, n) -> bySubjectWire.put(s.wire(), n));
      Map<String, Integer> pinnedBySubject = new TreeMap<>();
      pin.get("bySubject").fields().forEachRemaining(e -> pinnedBySubject.put(e.getKey(), e.getValue().asInt()));
      assertThat(bySubjectWire).isEqualTo(pinnedBySubject).isEqualTo(Map.of("turkce", 116, "matematik", 157, "tarih", 105, "cografya", 109, "vatandaslik", 0));

      // W5-5 dispositions: 142 NOT_IMPORTED with the exporter's reason, 0 duplicates, 4 shared-stem pairs with a reason
      Map<LegacyItemDisposition, Long> byDisposition = rows.stream().collect(Collectors.groupingBy(LegacyItemMapRow::disposition, Collectors.counting()));
      assertThat(byDisposition.getOrDefault(LegacyItemDisposition.QUESTION_VERSION, 0L)).isEqualTo(487L);
      assertThat(byDisposition.getOrDefault(LegacyItemDisposition.NOT_IMPORTED, 0L)).isEqualTo(pin.get("nonPoolChallenges").asLong());
      assertThat(byDisposition.getOrDefault(LegacyItemDisposition.DUPLICATE, 0L)).isEqualTo(pin.get("duplicates").asLong());
      String nonPoolReason = pin.get("nonPoolReason").asText();
      assertThat(rows.stream().filter(r -> r.disposition() == LegacyItemDisposition.NOT_IMPORTED).map(LegacyItemMapRow::reason).collect(Collectors.toSet()))
          .containsExactly(nonPoolReason);

      Set<Set<String>> pinnedPairs = new java.util.HashSet<>();
      pin.get("sharedStemPairs").forEach(pair -> pinnedPairs.add(Set.of(pair.get(0).asText(), pair.get(1).asText())));
      Map<String, LegacyItemMapRow> rowById = rows.stream().collect(Collectors.toMap(LegacyItemMapRow::legacyItemId, r -> r));
      List<LegacyItemMapRow> sharedStemRows = rows.stream().filter(r -> r.reason() != null && r.reason().startsWith(SHARED_STEM_PREFIX)).toList();
      assertThat(sharedStemRows).hasSize(8);
      Set<Set<String>> pairs = new java.util.HashSet<>();
      for (LegacyItemMapRow r : sharedStemRows) {
        assertThat(r.disposition()).as(r.legacyItemId()).isEqualTo(LegacyItemDisposition.QUESTION_VERSION);
        String sibling = r.reason().substring(SHARED_STEM_PREFIX.length(), r.reason().indexOf(" (different answer)"));
        assertThat(r.reason()).isEqualTo(SHARED_STEM_PREFIX + sibling + " (different answer); imported as its own question");
        PoolItem self = live.items().get(r.legacyItemId());
        PoolItem other = live.items().get(sibling);
        assertThat(other).as("the sibling named by " + r.legacyItemId() + " is a pool item").isNotNull();
        assertThat(self.prompt().equals(other.prompt())).as(r.legacyItemId() + " shares its stem with " + sibling).isTrue();
        assertThat(self.correct().equals(other.correct())).as(r.legacyItemId() + " has a different answer from " + sibling).isFalse();
        assertThat(rowById.get(sibling).reason()).as("the sibling names it back").isEqualTo(SHARED_STEM_PREFIX + r.legacyItemId() + " (different answer); imported as its own question");
        pairs.add(Set.of(r.legacyItemId(), sibling));
      }
      assertThat(pairs).hasSize(4).isEqualTo(pinnedPairs);

      // the comparison bites: one planted stem mutation → exactly one finding, keys and hashes only
      String plantedId = new TreeSet<>(live.items().keySet()).first();
      PoolItem original = live.items().get(plantedId);
      String plantedStem = original.prompt() + " [w6q planted]";
      Map<String, PoolItem> mutated = new LinkedHashMap<>(live.items());
      mutated.put(plantedId, original.withPrompt(plantedStem));
      List<Finding> planted = compare(mutated, live.nonPoolReasons(), rows, lookup);
      assertThat(planted).hasSize(1);
      Finding f = planted.get(0);
      assertThat(f.legacyId()).isEqualTo(plantedId);
      assertThat(f.field()).isEqualTo("stem");
      assertThat(f.expectedSha256()).isEqualTo(hash(plantedStem)).hasSize(64);
      assertThat(f.actualSha256()).isEqualTo(hash(original.prompt()));
      assertThat(f.toString()).doesNotContain(original.prompt()).doesNotContain(plantedStem).doesNotContain(original.correct());

      Map<String, Object> report = new LinkedHashMap<>();
      report.put("slice", "W6-Q");
      report.put("check", "question-bank-publication-parity");
      report.put("target", "@kpss/study-content getQuestionPool() (live, via " + DRIVER + ")");
      report.put("revision", live.revision());
      report.put("versionsCompared", artifacts.size());
      report.put("bySubject", bySubjectWire);
      report.put("legacyItemMapRows", rows.size());
      report.put("nonPoolChallenges", byDisposition.getOrDefault(LegacyItemDisposition.NOT_IMPORTED, 0L));
      report.put("duplicates", byDisposition.getOrDefault(LegacyItemDisposition.DUPLICATE, 0L));
      report.put("sharedStemPairs", pairs.size());
      report.put("findings", findings.stream().map(Finding::toString).toList());
      report.put("plantedMutationFindings", planted.size());
      writeReport(report);
    }
  }
}
