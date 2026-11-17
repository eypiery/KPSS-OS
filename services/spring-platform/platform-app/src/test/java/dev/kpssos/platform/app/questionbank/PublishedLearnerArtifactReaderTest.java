package dev.kpssos.platform.app.questionbank;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.questionbank.delivery.DeliveryOption;
import dev.kpssos.platform.questionbank.delivery.LearnerSafety;
import dev.kpssos.platform.questionbank.derivation.LearnerSafeQuestionVersion;
import dev.kpssos.platform.questionbank.derivation.PublishedQuestionVersionReader;
import dev.kpssos.platform.questionbank.domain.Difficulty;
import dev.kpssos.platform.questionbank.domain.QuestionCanonicalJson;
import dev.kpssos.platform.questionbank.domain.QuestionOrigin;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W6-T (WAVE6_EXECUTION_BRIEF §4 W6-T): the app-layer owner read of {@code questionBank.getLearnerQuestionArtifact} v1
 * against a fake {@link PublishedQuestionVersionReader} — field mapping in the contract member order, unknown id → empty,
 * a row whose stored content does not hash to its {@code contentHash} → refused (never served), and an empty forbidden-key
 * scan. Every value is synthetic.
 */
class PublishedLearnerArtifactReaderTest {

  private static final UUID VERSION = UUID.fromString("00000000-0000-4000-8000-0000000a7001");
  private static final UUID QUESTION = UUID.fromString("00000000-0000-4000-8000-0000000a7002");
  private static final UUID CONCEPT_1 = UUID.fromString("00000000-0000-4000-8000-0000000c7001");
  private static final UUID CONCEPT_2 = UUID.fromString("00000000-0000-4000-8000-0000000c7002");
  private static final UUID OPTION_A = UUID.fromString("00000000-0000-4000-8000-00000000a0a1");
  private static final UUID OPTION_B = UUID.fromString("00000000-0000-4000-8000-00000000a0b2");
  private static final UUID OPTION_C = UUID.fromString("00000000-0000-4000-8000-00000000a0c3");

  /** A fake reader over an in-memory map (the learner-safe plane only). */
  private static final class FakeVersions implements PublishedQuestionVersionReader {
    final Map<UUID, LearnerSafeQuestionVersion> rows = new HashMap<>();
    final List<UUID> asked = new ArrayList<>();

    @Override
    public Optional<LearnerSafeQuestionVersion> find(UUID questionVersionId) {
      asked.add(questionVersionId);
      return Optional.ofNullable(rows.get(questionVersionId));
    }
  }

  /** A verifying learner-safe row (its content hash is computed exactly as the W5-L publish computes it). */
  private static LearnerSafeQuestionVersion row(RationaleReleasePolicy policy, String releasedRationale, String hashOverride) {
    List<DeliveryOption> options =
        List.of(new DeliveryOption(OPTION_A, "sentetik seçenek A"), new DeliveryOption(OPTION_B, "sentetik seçenek B"), new DeliveryOption(OPTION_C, "sentetik seçenek C"));
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("questionId", QUESTION.toString());
    body.put("subject", QuestionSubject.TARIH.wire());
    body.put("stem", "Sentetik soru kökü?");
    List<Map<String, Object>> opts = new ArrayList<>();
    for (DeliveryOption o : options) {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("id", o.id().toString());
      m.put("text", o.text());
      opts.add(m);
    }
    body.put("options", opts);
    body.put("difficulty", Difficulty.ORTA.wire());
    body.put("conceptIds", List.of(CONCEPT_1.toString(), CONCEPT_2.toString()));
    body.put("rationaleReleasePolicy", policy.wire());
    body.put("releasedRationale", releasedRationale);
    String hash = hashOverride != null ? hashOverride : QuestionCanonicalJson.sha256Hex(QuestionCanonicalJson.write(body));
    return new LearnerSafeQuestionVersion(
        VERSION,
        QUESTION,
        3,
        QuestionOrigin.AUTHORED,
        QuestionSubject.TARIH,
        "Sentetik soru kökü?",
        options,
        Difficulty.ORTA,
        List.of(CONCEPT_1, CONCEPT_2),
        policy,
        releasedRationale,
        hash,
        Instant.parse("2026-11-18T00:00:00Z"));
  }

  @Test
  void mapsTheLearnerSafeRowToTheContractResponseInContractOrder() {
    FakeVersions versions = new FakeVersions();
    LearnerSafeQuestionVersion stored = row(RationaleReleasePolicy.ALWAYS, "sentetik açıklama", null);
    versions.rows.put(VERSION, stored);

    Map<String, Object> response = new PublishedLearnerArtifactReader(versions).find(VERSION).orElseThrow();

    assertThat(response.keySet())
        .containsExactly("questionVersionId", "questionId", "publishSequence", "rationaleReleasePolicy", "contentHash", "artifact");
    assertThat(response.get("questionVersionId")).isEqualTo(VERSION.toString());
    assertThat(response.get("questionId")).isEqualTo(QUESTION.toString());
    assertThat(response.get("publishSequence")).isEqualTo(3);
    assertThat(response.get("rationaleReleasePolicy")).isEqualTo("ALWAYS");
    assertThat(response.get("contentHash")).isEqualTo(stored.contentHash());

    @SuppressWarnings("unchecked")
    Map<String, Object> artifact = (Map<String, Object>) response.get("artifact");
    assertThat(artifact.keySet()).containsExactly("questionVersionId", "subject", "stem", "options", "difficulty", "conceptIds", "releasedRationale");
    assertThat(artifact.get("questionVersionId")).isEqualTo(VERSION.toString());
    assertThat(artifact.get("subject")).isEqualTo("tarih");
    assertThat(artifact.get("stem")).isEqualTo("Sentetik soru kökü?");
    assertThat(artifact.get("difficulty")).isEqualTo("orta");
    assertThat(artifact.get("conceptIds")).isEqualTo(List.of(CONCEPT_1.toString(), CONCEPT_2.toString()));
    assertThat(artifact.get("releasedRationale")).isEqualTo("sentetik açıklama");
    @SuppressWarnings("unchecked")
    List<Map<String, Object>> options = (List<Map<String, Object>>) artifact.get("options");
    assertThat(options).extracting(o -> o.get("id")).containsExactly(OPTION_A.toString(), OPTION_B.toString(), OPTION_C.toString());
    assertThat(options).allSatisfy(o -> assertThat(o.keySet()).containsExactly("id", "text"));

    // the rebuilt QuestionBankPublishedQuestionBody (C24, as Node rebuilds it) hashes to contentHash
    Map<String, Object> rebuilt = new LinkedHashMap<>();
    rebuilt.put("questionId", response.get("questionId"));
    rebuilt.put("subject", artifact.get("subject"));
    rebuilt.put("stem", artifact.get("stem"));
    rebuilt.put("options", artifact.get("options"));
    rebuilt.put("difficulty", artifact.get("difficulty"));
    rebuilt.put("conceptIds", artifact.get("conceptIds"));
    rebuilt.put("rationaleReleasePolicy", response.get("rationaleReleasePolicy"));
    rebuilt.put("releasedRationale", artifact.get("releasedRationale"));
    assertThat(QuestionCanonicalJson.sha256Hex(QuestionCanonicalJson.write(rebuilt))).isEqualTo(response.get("contentHash"));
  }

  @Test
  void aNonAlwaysVersionCarriesNoRationale() {
    FakeVersions versions = new FakeVersions();
    versions.rows.put(VERSION, row(RationaleReleasePolicy.AFTER_ANSWER, null, null));
    Map<String, Object> response = new PublishedLearnerArtifactReader(versions).find(VERSION).orElseThrow();
    assertThat(response.get("rationaleReleasePolicy")).isEqualTo("AFTER_ANSWER");
    @SuppressWarnings("unchecked")
    Map<String, Object> artifact = (Map<String, Object>) response.get("artifact");
    assertThat(artifact).containsEntry("releasedRationale", null);
  }

  @Test
  void anUnknownIdIsEmpty() {
    FakeVersions versions = new FakeVersions();
    assertThat(new PublishedLearnerArtifactReader(versions).find(VERSION)).isEmpty();
    assertThat(versions.asked).containsExactly(VERSION);
  }

  @Test
  void aRowWhoseContentHashDoesNotVerifyIsRefusedNeverServed() {
    FakeVersions versions = new FakeVersions();
    versions.rows.put(VERSION, row(RationaleReleasePolicy.ALWAYS, "sentetik açıklama", "0".repeat(64)));
    assertThatThrownBy(() -> new PublishedLearnerArtifactReader(versions).find(VERSION))
        .isInstanceOfSatisfying(
            PlatformException.class,
            e -> {
              assertThat(e.category()).isEqualTo(ErrorCategory.INTERNAL);
              assertThat(e.code()).isEqualTo(PublishedLearnerArtifactReader.REFUSED_CODE);
              assertThat(e.getMessage()).doesNotContain("Sentetik soru kökü").doesNotContain("sentetik seçenek");
            });
  }

  @Test
  void aRowThatBreaksTheReleasePolicyIsRefused() {
    FakeVersions versions = new FakeVersions();
    // a released rationale under AFTER_ANSWER violates T7 — the static deriver refuses it even with a matching hash
    versions.rows.put(VERSION, row(RationaleReleasePolicy.AFTER_ANSWER, "sızmaması gereken açıklama", null));
    assertThatThrownBy(() -> new PublishedLearnerArtifactReader(versions).find(VERSION))
        .isInstanceOf(PlatformException.class)
        .hasMessageNotContaining("sızmaması gereken açıklama");
  }

  @Test
  void theResponseCarriesNoForbiddenLearnerKey() {
    FakeVersions versions = new FakeVersions();
    versions.rows.put(VERSION, row(RationaleReleasePolicy.ALWAYS, "sentetik açıklama", null));
    Map<String, Object> response = new PublishedLearnerArtifactReader(versions).find(VERSION).orElseThrow();
    assertThat(LearnerSafety.forbiddenKeys(response)).isEmpty();
  }
}
