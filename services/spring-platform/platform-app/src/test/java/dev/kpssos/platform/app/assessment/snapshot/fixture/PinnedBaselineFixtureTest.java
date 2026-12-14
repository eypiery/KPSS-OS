package dev.kpssos.platform.app.assessment.snapshot.fixture;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.questionbank.QuestionBankModule;
import dev.kpssos.platform.questionbank.baseline.BaselineQuestionImporter;
import dev.kpssos.platform.questionbank.baseline.BaselineQuestionMapper;
import dev.kpssos.platform.questionbank.baseline.JsonStudyContentPoolSource;
import dev.kpssos.platform.questionbank.baseline.StudyContentPool;
import dev.kpssos.platform.questionbank.derivation.DerivedQuestionArtifacts;
import dev.kpssos.platform.questionbank.derivation.LearnerSafeQuestionVersion;
import dev.kpssos.platform.questionbank.derivation.PostgresPublishedQuestionVersionReader;
import dev.kpssos.platform.questionbank.derivation.PostgresQuestionVersionSecretReader;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import dev.kpssos.platform.questionbank.derivation.QuestionVersionSecretRecord;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

/**
 * W9-E drift and provenance check of the frozen pinned fixture {@value PinnedBaselineFixtureGenerator#FIXTURE}
 * (WAVE9_EXECUTION_BRIEF §4 "W9-E"; DEV_READY(9) item 3).
 *
 * <ul>
 *   <li><b>Drift</b>: a FRESH Question Bank baseline import into real PostgreSQL 17 (every committed migration, the
 *       context's runtime and secure roles), then {@link QuestionArtifactDeriver#derive} per item, rendered by {@link
 *       PinnedBaselineFixtureGenerator}, is byte-equal to the committed file. The pure mint + derive path gives the same
 *       bytes, so the stored rows and the mapper agree.
 *   <li><b>Provenance</b>: the header names pool {@value PinnedBaselineFixtureGenerator#POOL_REVISION} with the sha256 of
 *       the committed pool resource, which is also the sha256 W9-L's grading fixtures record; the question set is exactly
 *       the grading fixtures' item set; every {@code correctOptionId} resolves to the option whose text is the pool
 *       item's {@code correct}.
 * </ul>
 *
 * <p>Regeneration is an explicit act: {@code -Dw9e.regeneratePinnedFixture=true -Dw9e.generatedAtHead=<full sha>}
 * rewrites the file from the real import and then fails, so a regeneration never passes silently. A missing file or
 * prerequisite FAILS, never skips. Lives in {@code app.assessment.snapshot..} (T12: the only composition package that may
 * reach Question Bank classes); the question content is never printed, mismatches are reported by legacy id only.
 */
class PinnedBaselineFixtureTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String RUNTIME_ROLE = "kpss_question_bank_app";
  private static final String SECURE_ROLE = "kpss_question_bank_secure";
  private static final String RUNTIME_PW = "syn_w9e_qb_rt_pw"; // synthetic — never a real secret
  private static final String SECURE_PW = "syn_w9e_qb_sec_pw"; // synthetic — never a real secret
  private static final Instant AT = Instant.parse("2026-11-13T03:00:00.123456Z");

  @Test
  void aFreshBaselineImportPlusDeriveIsByteEqualToTheCommittedFixture() throws Exception {
    String committed = new String(PinnedBaselineFixtureGenerator.readBytes(PinnedBaselineFixtureGenerator.FIXTURE), StandardCharsets.UTF_8);
    String head = JSON.readTree(committed).get("provenance").get("generatedAtHead").asText();
    List<String> ids = gradingItemIds();
    StudyContentPool pool = JsonStudyContentPoolSource.current().load();
    String poolSha = poolSha256();

    String suffix = Long.toHexString(System.nanoTime());
    String database = "w9e_fixture_" + suffix;
    String owner = "w9e_owner_" + suffix;
    String ownerPw = "syn_w9e_owner_" + suffix;
    ensureRole(RUNTIME_ROLE, RUNTIME_PW);
    ensureRole(SECURE_ROLE, SECURE_PW);
    PostgresSupport.execAdmin("CREATE ROLE " + owner + " LOGIN PASSWORD '" + ownerPw + "'");
    String url = PostgresSupport.createDatabase(database);
    try {
      PostgresSupport.execAdminOn(url, "GRANT ALL ON SCHEMA public TO " + owner);
      PostgresSupport.execAdminOn(url, "GRANT CREATE ON DATABASE " + database + " TO " + owner);
      try (HikariDataSource ownerDs = PostgresSupport.dataSource(url, owner, ownerPw)) {
        Flyway.configure().dataSource(ownerDs).locations("classpath:db/migration").cleanDisabled(true).load().migrate();
      }
      try (ContextBoundDataSource runtime =
              ContextBoundDataSource.create(
                  new ContextBoundDataSource.Spec(QuestionBankModule.CONTEXT_NAME, url, "question_bank", RUNTIME_ROLE, RUNTIME_PW, 4));
          ContextBoundDataSource secure =
              ContextBoundDataSource.create(
                  new ContextBoundDataSource.Spec(QuestionBankModule.SECURE_CONTEXT_NAME, url, "question_bank", SECURE_ROLE, SECURE_PW, 2))) {
        new BaselineQuestionImporter(runtime.dataSource(), new OutboxStore(runtime.jdbc(), JSON), Clock.fixed(AT, ZoneOffset.UTC)).importPool(pool);
        QuestionArtifactDeriver deriver =
            new QuestionArtifactDeriver(new PostgresPublishedQuestionVersionReader(runtime, JSON), new PostgresQuestionVersionSecretReader(secure, JSON));
        List<PinnedBaselineFixtureGenerator.Entry> entries = PinnedBaselineFixtureGenerator.entries(ids, deriver::derive);

        if (Boolean.getBoolean("w9e.regeneratePinnedFixture")) {
          String newHead = System.getProperty("w9e.generatedAtHead", "");
          assertThat(newHead).as("-Dw9e.generatedAtHead=<full sha> is required to regenerate").matches("^[0-9a-f]{40}$");
          Path out = PinnedBaselineFixtureGenerator.repoRoot().resolve(PinnedBaselineFixtureGenerator.FIXTURE);
          Files.writeString(out, PinnedBaselineFixtureGenerator.render(entries, poolSha, newHead), StandardCharsets.UTF_8);
          throw new AssertionError("pinned fixture regenerated at " + newHead + "; re-run without the flag to verify");
        }

        String regenerated = PinnedBaselineFixtureGenerator.render(entries, poolSha, head);
        assertThat(regenerated.equals(committed))
            .as("fresh import + derive() must be byte-equal to " + PinnedBaselineFixtureGenerator.FIXTURE + firstDifference(regenerated, committed))
            .isTrue();
      }
    } finally {
      PostgresSupport.dropDatabaseIfExists(database);
      PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + owner);
    }
  }

  @Test
  void thePureMintAndDerivePathRendersTheSameBytes() {
    String committed = new String(PinnedBaselineFixtureGenerator.readBytes(PinnedBaselineFixtureGenerator.FIXTURE), StandardCharsets.UTF_8);
    String head = readTree(committed).get("provenance").get("generatedAtHead").asText();
    Map<UUID, DerivedQuestionArtifacts> byVersion = new HashMap<>();
    for (StudyContentPool.Item item : JsonStudyContentPoolSource.current().load().items()) {
      PublishedQuestionVersion v = BaselineQuestionMapper.mint(item, AT);
      byVersion.put(v.questionVersionId(), QuestionArtifactDeriver.derive(LearnerSafeQuestionVersion.of(v), QuestionVersionSecretRecord.of(v)));
    }
    List<PinnedBaselineFixtureGenerator.Entry> entries =
        PinnedBaselineFixtureGenerator.entries(gradingItemIds(), id -> Optional.ofNullable(byVersion.get(id)));
    String rendered = PinnedBaselineFixtureGenerator.render(entries, poolSha256(), head);
    assertThat(rendered.equals(committed)).as("pure mint + derive" + firstDifference(rendered, committed)).isTrue();
  }

  @Test
  void theHeaderRecordsTheProvenanceAndEveryKeyResolvesToThePoolAnswer() {
    JsonNode fixture = readTree(new String(PinnedBaselineFixtureGenerator.readBytes(PinnedBaselineFixtureGenerator.FIXTURE), StandardCharsets.UTF_8));
    JsonNode grading = PinnedBaselineFixtureGenerator.readJson(PinnedBaselineFixtureGenerator.GRADING_FIXTURES);
    assertThat(fixture.get("format").asText()).isEqualTo(PinnedBaselineFixtureGenerator.FORMAT);
    JsonNode provenance = fixture.get("provenance");
    String poolSha = poolSha256();
    assertThat(provenance.get("pool").get("revision").asText()).isEqualTo(PinnedBaselineFixtureGenerator.POOL_REVISION);
    assertThat(provenance.get("pool").get("sha256").asText()).isEqualTo(poolSha);
    assertThat(grading.get("pool").get("revision").asText()).isEqualTo(PinnedBaselineFixtureGenerator.POOL_REVISION);
    assertThat(grading.get("pool").get("sha256").asText()).as("W9-L recorded the same pool bytes").isEqualTo(poolSha);
    assertThat(provenance.get("generator").asText()).isEqualTo(PinnedBaselineFixtureGenerator.class.getName());
    assertThat(provenance.get("generatedAtHead").asText()).matches("^[0-9a-f]{40}$");

    List<String> ids = gradingItemIds();
    assertThat(fixture.get("questionCount").asInt()).isEqualTo(ids.size());
    Map<String, StudyContentPool.Item> pool = new HashMap<>();
    for (StudyContentPool.Item item : JsonStudyContentPoolSource.current().load().items()) pool.put(item.legacyId(), item);
    int i = 0;
    for (JsonNode q : fixture.get("questions")) {
      String legacyId = q.get("legacyItemId").asText();
      assertThat(legacyId).isEqualTo(ids.get(i++));
      assertThat(q.get("questionVersionId").asText()).isEqualTo(PinnedBaselineFixtureGenerator.versionIdOf(legacyId).toString());
      assertThat(q.get("snapshot").get("questionVersionId").asText()).isEqualTo(q.get("questionVersionId").asText());
      assertThat(q.get("snapshot").get("contentHash").asText()).isEqualTo(q.get("contentHash").asText());
      String correctText = null;
      for (JsonNode o : q.get("snapshot").get("options")) {
        if (o.get("id").asText().equals(q.get("correctOptionId").asText())) correctText = o.get("text").asText();
      }
      assertThat(correctText).as(legacyId + " correctOptionId names one of its options").isNotNull();
      assertThat(correctText.equals(pool.get(legacyId).correct())).as(legacyId + " correctOptionId resolves to the pool answer").isTrue();
    }
    assertThat(i).isEqualTo(ids.size());
  }

  private static List<String> gradingItemIds() {
    return PinnedBaselineFixtureGenerator.legacyItemIds(PinnedBaselineFixtureGenerator.readJson(PinnedBaselineFixtureGenerator.GRADING_FIXTURES));
  }

  private static String poolSha256() {
    return PinnedBaselineFixtureGenerator.sha256Hex(PinnedBaselineFixtureGenerator.readBytes(PinnedBaselineFixtureGenerator.POOL_RESOURCE));
  }

  private static JsonNode readTree(String text) {
    try {
      return JSON.readTree(text);
    } catch (Exception e) {
      throw new IllegalStateException("the pinned fixture is not JSON", e);
    }
  }

  /** Creates the role when absent, (re)sets its synthetic password; the migrations' grant blocks then grant it. */
  private static void ensureRole(String role, String password) {
    PostgresSupport.execAdmin(
        "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '" + role + "') THEN CREATE ROLE " + role
            + " LOGIN; END IF; END $$");
    PostgresSupport.execAdmin("ALTER ROLE " + role + " LOGIN PASSWORD '" + password + "'");
  }

  /** The 1-based line of the first difference (never the content: the fixture carries answer keys). */
  private static String firstDifference(String a, String b) {
    if (a.equals(b)) return "";
    String[] la = a.split("\n", -1);
    String[] lb = b.split("\n", -1);
    for (int i = 0; i < Math.min(la.length, lb.length); i++) {
      if (!la[i].equals(lb[i])) return " (first difference at line " + (i + 1) + ")";
    }
    return " (line counts differ: " + la.length + " vs " + lb.length + ")";
  }
}
