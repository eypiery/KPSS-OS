package dev.kpssos.platform.questionbank.derivation;

import static dev.kpssos.platform.questionbank.derivation.DeliveryGoldens.ARTIFACTS;
import static dev.kpssos.platform.questionbank.derivation.DeliveryGoldens.text;
import static dev.kpssos.platform.questionbank.derivation.DeliveryGoldens.tree;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionDelivery;
import dev.kpssos.platform.questionbank.delivery.LearnerSafety;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W5-M — the answer-key leak contract, Spring half (WAVE5_EXECUTION_BRIEF §4 "W5-M" (b), M15.4 exit item), on the SAME
 * golden vectors as {@code packages/contracts/src/__tests__/answer-key-leak.test.ts}:
 *
 * <ul>
 *   <li>the W5-L publish of each canary draft writes exactly the golden learner-safe row, secret row and event payload;
 *   <li>the deriver reproduces all three golden artifacts byte for byte;
 *   <li>every secret sentinel reaches the secure grading artifact and nothing learner-facing (learner artifact, attempt
 *       snapshot, published event); the key ban is clean on everything learner-facing and bites on the grading artifact;
 *   <li>the correctness mapping is not encoded (every correct position of the same draft gives identical learner content,
 *       snapshot, event and hash) and the correct position is not constant;
 *   <li>the deriver fails closed on every inconsistent pair, the content-hash tamper included.
 * </ul>
 */
class AnswerKeyLeakContractTest {

  @Test
  void theW5lPublishWritesExactlyTheGoldenRowsAndEvent() {
    assertThat(ARTIFACTS.get("scenarios").size()).isGreaterThanOrEqualTo(4);
    for (JsonNode s : ARTIFACTS.get("scenarios")) {
      String name = s.get("name").asText();
      PublishedQuestionVersion v = DeliveryGoldens.mint(s.get("input"), null);
      assertThat(LearnerSafeQuestionVersion.of(v)).as(name + " version row").isEqualTo(DeliveryGoldens.version(s.get("version")));
      assertThat(QuestionVersionSecretRecord.of(v)).as(name + " secret row").isEqualTo(DeliveryGoldens.secret(s.get("secret")));
      assertThat(tree(v.eventPayload())).as(name + " event payload").isEqualTo(s.get("eventPayload"));
      for (int i = 0; i < v.options().size(); i++) {
        assertThat(v.options().get(i).id()).isEqualTo(QuestionBankIdentity.optionId(v.questionVersionId(), i));
      }
    }
  }

  @Test
  void theDeriverReproducesEveryGoldenArtifact() {
    for (JsonNode s : ARTIFACTS.get("scenarios")) {
      String name = s.get("name").asText();
      DerivedQuestionArtifacts d = QuestionArtifactDeriver.derive(DeliveryGoldens.version(s.get("version")), DeliveryGoldens.secret(s.get("secret")));
      assertThat(tree(d.learner().toJson())).as(name + " learner").isEqualTo(s.get("learner"));
      assertThat(tree(d.attemptSnapshot().toJson())).as(name + " attempt snapshot").isEqualTo(s.get("attemptSnapshot"));
      assertThat(tree(d.grading().toJson())).as(name + " grading").isEqualTo(s.get("grading"));
      // member order is the contract order
      assertThat(new ArrayList<>(d.learner().toJson().keySet())).isEqualTo(fieldNames(s.get("learner")));
      assertThat(new ArrayList<>(d.attemptSnapshot().toJson().keySet())).isEqualTo(fieldNames(s.get("attemptSnapshot")));
      assertThat(new ArrayList<>(d.grading().toJson().keySet())).isEqualTo(fieldNames(s.get("grading")));
    }
  }

  @Test
  void everySecretSentinelReachesOnlyTheSecureGradingArtifact() {
    int sentinels = 0;
    for (JsonNode s : ARTIFACTS.get("scenarios")) {
      String name = s.get("name").asText();
      PublishedQuestionVersion v = DeliveryGoldens.mint(s.get("input"), null);
      DerivedQuestionArtifacts d = QuestionArtifactDeriver.derive(LearnerSafeQuestionVersion.of(v), QuestionVersionSecretRecord.of(v));
      String grading = text(d.grading().toJson());
      Map<String, String> learnerFacing =
          Map.of(
              "learner", text(d.learner().toJson()),
              "attemptSnapshot", text(d.attemptSnapshot().toJson()),
              "event", text(v.eventPayload()));
      for (JsonNode sentinel : s.get("secretSentinels")) {
        sentinels++;
        assertThat(grading).as(name + " grading holds the sentinel").contains(sentinel.asText());
        learnerFacing.forEach((k, t) -> assertThat(t).as(name + "." + k).doesNotContain(sentinel.asText()));
      }
      assertThat(LearnerSafety.forbiddenKeys(d.learner().toJson())).as(name).isEmpty();
      assertThat(LearnerSafety.forbiddenKeys(d.attemptSnapshot().toJson())).as(name).isEmpty();
      assertThat(LearnerSafety.forbiddenKeys(v.eventPayload())).as(name).isEmpty();
      assertThat(LearnerSafety.forbiddenKeys(d.grading().toJson())).as(name).contains("$.answerKey", "$.answerKey.correctOptionId", "$.rubric", "$.unreleasedRationale");
      // the correct option id is learner-visible only as one option id among all of them, never singled out
      String correct = d.grading().correctOptionId().toString();
      assertThat(occurrences(learnerFacing.get("learner"), correct)).as(name).isEqualTo(1);
    }
    assertThat(sentinels).isGreaterThanOrEqualTo(5);
  }

  @Test
  void theCorrectnessMappingIsNotEncoded() {
    JsonNode input = ARTIFACTS.get("scenarios").get(0).get("input");
    JsonNode permutations = ARTIFACTS.get("permutations");
    int n = input.get("draft").get("options").size();
    assertThat(permutations.size()).isEqualTo(n);
    PublishedQuestionVersion first = DeliveryGoldens.mint(input, 0);
    DerivedQuestionArtifacts firstD = QuestionArtifactDeriver.derive(LearnerSafeQuestionVersion.of(first), QuestionVersionSecretRecord.of(first));
    Set<UUID> keys = new HashSet<>();
    for (int p = 0; p < n; p++) {
      PublishedQuestionVersion v = DeliveryGoldens.mint(input, p);
      DerivedQuestionArtifacts d = QuestionArtifactDeriver.derive(LearnerSafeQuestionVersion.of(v), QuestionVersionSecretRecord.of(v));
      assertThat(v.contentHash()).as("hash at %d", p).isEqualTo(first.contentHash());
      assertThat(v.eventPayload()).as("event at %d", p).isEqualTo(first.eventPayload());
      assertThat(d.learner()).as("learner at %d", p).isEqualTo(firstD.learner());
      assertThat(d.attemptSnapshot()).as("snapshot at %d", p).isEqualTo(firstD.attemptSnapshot());
      assertThat(v.correctOptionId()).isEqualTo(QuestionBankIdentity.optionId(v.questionVersionId(), p));
      keys.add(v.correctOptionId());
      JsonNode golden = permutations.get(p);
      assertThat(golden.get("correctOptionPosition").asInt()).isEqualTo(p);
      assertThat(golden.get("correctOptionId").asText()).isEqualTo(v.correctOptionId().toString());
      assertThat(tree(v.eventPayload())).isEqualTo(golden.get("eventPayload"));
      assertThat(tree(d.learner().toJson())).isEqualTo(golden.get("learner"));
      assertThat(tree(d.attemptSnapshot().toJson())).isEqualTo(golden.get("attemptSnapshot"));
    }
    assertThat(keys).hasSize(n);
  }

  @Test
  void theCorrectPositionIsNotConstant() {
    Set<Integer> positions = new HashSet<>();
    for (JsonNode s : ARTIFACTS.get("scenarios")) {
      PublishedQuestionVersion v = DeliveryGoldens.mint(s.get("input"), null);
      DerivedQuestionArtifacts d = QuestionArtifactDeriver.derive(LearnerSafeQuestionVersion.of(v), QuestionVersionSecretRecord.of(v));
      int at = -1;
      for (int i = 0; i < d.learner().options().size(); i++) {
        if (d.learner().options().get(i).id().equals(d.grading().correctOptionId())) at = i;
      }
      assertThat(at).isEqualTo(s.get("input").get("draft").get("correctOptionPosition").asInt());
      List<String> authored = new ArrayList<>();
      s.get("input").get("draft").get("options").forEach(o -> authored.add(o.get("text").asText()));
      assertThat(d.learner().options().stream().map(o -> o.text()).toList()).isEqualTo(authored);
      positions.add(at);
    }
    assertThat(positions).hasSizeGreaterThanOrEqualTo(3);
  }

  @Test
  void theDeriverFailsClosedOnEveryInconsistentPair() {
    assertThat(ARTIFACTS.get("rejected").size()).isGreaterThanOrEqualTo(5);
    for (JsonNode r : ARTIFACTS.get("rejected")) {
      assertThatThrownBy(() -> QuestionArtifactDeriver.derive(DeliveryGoldens.version(r.get("version")), DeliveryGoldens.secret(r.get("secret"))))
          .as(r.get("name").asText())
          .isInstanceOf(QuestionArtifactDerivationException.class)
          .satisfies(e -> assertThat(e.getMessage()).doesNotContain("QB-LEAK-CANARY"));
    }
  }

  @Test
  void deliveryServesDerivedArtifactsThroughTheKeyBan() {
    JsonNode s = ARTIFACTS.get("scenarios").get(2);
    LearnerSafeQuestionVersion row = DeliveryGoldens.version(s.get("version"));
    QuestionVersionSecretRecord secret = DeliveryGoldens.secret(s.get("secret"));
    QuestionArtifactDeriver deriver = new QuestionArtifactDeriver(id -> id.equals(row.questionVersionId()) ? Optional.of(row) : Optional.empty(), id -> id.equals(secret.questionVersionId()) ? Optional.of(secret) : Optional.empty());
    LearnerQuestionDelivery delivery = new LearnerQuestionDelivery(deriver);
    assertThat(tree(delivery.learnerArtifactJson(row.questionVersionId()).orElseThrow())).isEqualTo(s.get("learner"));
    assertThat(tree(delivery.attemptSnapshotJson(row.questionVersionId()).orElseThrow())).isEqualTo(s.get("attemptSnapshot"));
    assertThat(tree(deriver.derive(row.questionVersionId()).orElseThrow().grading().toJson())).isEqualTo(s.get("grading"));
    UUID unknown = UUID.fromString("00000000-0000-4000-8000-0000000000aa");
    assertThat(delivery.learnerArtifactJson(unknown)).isEmpty();
    assertThat(deriver.derive(unknown)).isEmpty();
    // a version without its answer-key row is refused, never half-derived
    QuestionArtifactDeriver noSecret = new QuestionArtifactDeriver(id -> Optional.of(row), id -> Optional.empty());
    assertThatThrownBy(() -> noSecret.derive(row.questionVersionId())).isInstanceOf(QuestionArtifactDerivationException.class);
  }

  @Test
  void theContractRecordsHaveExactlyTheGeneratedContractMembers() {
    JsonNode s = ARTIFACTS.get("scenarios").get(0);
    DerivedQuestionArtifacts d = QuestionArtifactDeriver.derive(DeliveryGoldens.version(s.get("version")), DeliveryGoldens.secret(s.get("secret")));
    assertThat(d.learner().toJson().keySet()).containsExactlyElementsOf(generatedFields(dev.kpssos.contracts.generated.LearnerQuestionArtifact.class));
    assertThat(d.attemptSnapshot().toJson().keySet()).containsExactlyElementsOf(generatedFields(dev.kpssos.contracts.generated.AttemptServingQuestionSnapshot.class));
    assertThat(d.grading().toJson().keySet()).containsExactlyElementsOf(generatedFields(dev.kpssos.contracts.generated.SecureGradingArtifact.class));
  }

  private static List<String> generatedFields(Class<?> type) {
    return Arrays.stream(type.getDeclaredFields()).filter(f -> !Modifier.isStatic(f.getModifiers())).map(Field::getName).toList();
  }

  private static List<String> fieldNames(JsonNode node) {
    List<String> names = new ArrayList<>();
    node.fieldNames().forEachRemaining(names::add);
    return names;
  }

  private static int occurrences(String haystack, String needle) {
    int count = 0;
    for (int i = haystack.indexOf(needle); i >= 0; i = haystack.indexOf(needle, i + 1)) count++;
    return count;
  }
}
