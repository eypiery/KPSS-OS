package dev.kpssos.platform.questionbank.derivation;

import static dev.kpssos.platform.questionbank.derivation.DeliveryGoldens.ARTIFACTS;
import static dev.kpssos.platform.questionbank.derivation.DeliveryGoldens.tree;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning.Fixtures;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionDelivery;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import dev.kpssos.platform.questionbank.domain.QuestionOrigin;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the W5-M deriver against the committed V017 schema and grants (decision T6): the learner-safe row
 * is read as the RUNTIME role, the answer key ONLY as the SECURE reader role, and the derived artifacts equal the golden
 * ones. Each role is refused the other's plane by the database itself, and each Postgres reader refuses the wrong pool at
 * construction.
 */
class QuestionArtifactDerivationIT {

  private static final ObjectMapper JSON = new ObjectMapper();

  /** Writes a golden scenario's version (and its gapless predecessors) and secret rows as the migration owner. */
  private static void publish(JdbcClient owner, JsonNode input) {
    PublishedQuestionVersion target = DeliveryGoldens.mint(input, null);
    boolean authored = target.origin() == QuestionOrigin.AUTHORED;
    // the question header with the scenario's own subject (Fixtures.question pins a fixed subject)
    owner
        .sql(
            "INSERT INTO question_bank.question (id, subject, status, origin, created_by, unit_owner_id, domain_owner_id,"
                + " created_at, updated_at) VALUES (?::uuid, ?, 'published', ?, ?::uuid, ?::uuid, ?::uuid, now(), now())")
        .params(
            target.questionId().toString(),
            target.subject().wire(),
            target.origin().wire(),
            authored ? Fixtures.AUTHOR.toString() : null,
            authored ? Fixtures.UNIT_OWNER.toString() : null,
            authored ? Fixtures.DOMAIN_OWNER.toString() : null)
        .update();
    if (authored) Fixtures.draft(owner, target.questionId(), 1, Fixtures.AUTHOR);
    for (int seq = 1; seq <= target.publishSequence(); seq++) {
      com.fasterxml.jackson.databind.node.ObjectNode in = (com.fasterxml.jackson.databind.node.ObjectNode) input.deepCopy();
      in.put("publishSequence", seq);
      PublishedQuestionVersion v = DeliveryGoldens.mint(in, null);
      owner
          .sql(
              "INSERT INTO question_bank.question_version (id, question_id, publish_sequence, origin, source_revision, stem, options,"
                  + " difficulty, concept_ids, rationale_release_policy, released_rationale, content_hash, published_at, published_by)"
                  + " VALUES (?::uuid, ?::uuid, ?, ?, ?, ?, ?::jsonb, ?, ?::uuid[], ?, ?, ?, ?, ?::uuid)")
          .params(
              v.questionVersionId().toString(),
              v.questionId().toString(),
              v.publishSequence(),
              v.origin().wire(),
              authored ? 1 : null,
              v.stem(),
              json(v.optionsJson()),
              v.difficulty() == null ? null : v.difficulty().wire(),
              v.conceptIds().stream().map(UUID::toString).collect(Collectors.joining(",", "{", "}")),
              v.rationaleReleasePolicy().wire(),
              v.releasedRationale(),
              v.contentHash(),
              OffsetDateTime.ofInstant(v.publishedAt(), ZoneOffset.UTC),
              authored ? Fixtures.AUTHOR.toString() : null)
          .update();
      owner
          .sql(
              "INSERT INTO question_bank.question_version_secret (question_version_id, answer_key, rubric, unreleased_rationale, created_at)"
                  + " VALUES (?::uuid, ?::jsonb, ?::jsonb, ?, now())")
          .params(v.questionVersionId().toString(), json(v.answerKey()), v.rubric() == null ? null : json(v.rubric()), v.unreleasedRationale())
          .update();
    }
  }

  /** SQLSTATE 42501 insufficient_privilege, whatever the server's message language. */
  private static void isPermissionDenied(Throwable t) {
    Throwable c = t;
    while (c != null && !(c instanceof java.sql.SQLException)) c = c.getCause();
    assertThat(c).as("an SQLException cause").isNotNull();
    assertThat(((java.sql.SQLException) c).getSQLState()).isEqualTo("42501");
  }

  private static String json(Object value) {
    try {
      return JSON.writeValueAsString(value);
    } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
      throw new IllegalStateException(e);
    }
  }

  @Test
  void theDeriverReadsEachPlaneThroughItsOwnRoleAndReproducesTheGoldens() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource secure = p.newSecureDataSource()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      for (JsonNode s : ARTIFACTS.get("scenarios")) publish(owner, s.get("input"));

      QuestionArtifactDeriver deriver =
          new QuestionArtifactDeriver(new PostgresPublishedQuestionVersionReader(runtime, JSON), new PostgresQuestionVersionSecretReader(secure, JSON));
      LearnerQuestionDelivery delivery = new LearnerQuestionDelivery(deriver);
      PostgresPublishedQuestionVersionReader rows = new PostgresPublishedQuestionVersionReader(runtime, JSON);
      for (JsonNode s : ARTIFACTS.get("scenarios")) {
        String name = s.get("name").asText();
        UUID versionId = UUID.fromString(s.get("version").get("questionVersionId").asText());
        // the stored learner-safe row round-trips exactly (field-level diff before any hash check)
        assertThat(rows.find(versionId).orElseThrow()).as(name + " stored row").usingRecursiveComparison().isEqualTo(DeliveryGoldens.version(s.get("version")));
        DerivedQuestionArtifacts d = deriver.derive(versionId).orElseThrow();
        assertThat(tree(d.learner().toJson())).as(name).isEqualTo(s.get("learner"));
        assertThat(tree(d.attemptSnapshot().toJson())).as(name).isEqualTo(s.get("attemptSnapshot"));
        assertThat(tree(d.grading().toJson())).as(name).isEqualTo(s.get("grading"));
        assertThat(tree(delivery.learnerArtifactJson(versionId).orElseThrow())).as(name).isEqualTo(s.get("learner"));
        assertThat(tree(delivery.attemptSnapshotJson(versionId).orElseThrow())).as(name).isEqualTo(s.get("attemptSnapshot"));
      }
      UUID unknown = UUID.fromString("00000000-0000-4000-8000-0000000000ab");
      assertThat(deriver.derive(unknown)).isEmpty();
      assertThat(deriver.learnerArtifact(unknown)).isEmpty();
    }
  }

  @Test
  void eachRoleIsRefusedTheOtherPlaneAndEachReaderRefusesTheWrongPool() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource secure = p.newSecureDataSource()) {
      publish(JdbcClient.create(p.ownerConnection()), ARTIFACTS.get("scenarios").get(1).get("input"));
      // T6 in the database: the runtime role can never SELECT the answer key ...
      assertThatThrownBy(() -> runtime.jdbc().sql("SELECT answer_key::text FROM question_bank.question_version_secret").query(String.class).list())
          .satisfies(QuestionArtifactDerivationIT::isPermissionDenied);
      // ... and the secure reader can read nothing but the answer key
      assertThatThrownBy(() -> secure.jdbc().sql("SELECT stem FROM question_bank.question_version").query(String.class).list())
          .satisfies(QuestionArtifactDerivationIT::isPermissionDenied);
      assertThat(secure.jdbc().sql("SELECT count(*)::int FROM question_bank.question_version_secret").query(Integer.class).single()).isEqualTo(3);
      // and the adapters refuse the wrong pool before any query
      assertThatThrownBy(() -> new PostgresQuestionVersionSecretReader(runtime, JSON)).isInstanceOf(IllegalArgumentException.class);
      assertThatThrownBy(() -> new PostgresPublishedQuestionVersionReader(secure, JSON)).isInstanceOf(IllegalArgumentException.class);
    }
  }
}
