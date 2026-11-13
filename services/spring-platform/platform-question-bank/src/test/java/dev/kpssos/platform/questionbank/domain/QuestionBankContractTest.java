package dev.kpssos.platform.questionbank.domain;

import static dev.kpssos.platform.questionbank.domain.QuestionBankGoldens.COMMANDS;
import static dev.kpssos.platform.questionbank.domain.QuestionBankGoldens.EVENT;
import static dev.kpssos.platform.questionbank.domain.QuestionBankGoldens.JSON;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import dev.kpssos.contracts.generated.QuestionBankDifficulty;
import dev.kpssos.contracts.generated.QuestionBankQuestionOrigin;
import dev.kpssos.contracts.generated.QuestionBankRationaleReleasePolicy;
import dev.kpssos.contracts.generated.QuestionBankReviewOutcome;
import dev.kpssos.contracts.generated.QuestionBankStatus;
import dev.kpssos.contracts.generated.QuestionBankSubject;
import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * The Spring half of the W5-L contract: the domain reproduces the language-neutral golden vectors
 * ({@code contracts/conformance/question-bank.*.golden.json}) that the TypeScript contract test pins
 * to the JSON Schema — identity, the draft → body / canonical JSON / content hash / event payload /
 * secret derivation, the lifecycle and the command roles — and every domain vocabulary is exactly the
 * generated contract enum and the committed V017 CHECK list. The draft rules agree with the
 * TypeScript predicates on every valid and rejected golden command.
 */
class QuestionBankContractTest {

  private static final Path V017 =
      QuestionBankGoldens.repoRoot().resolve("services/spring-platform/platform-foundation/src/main/resources/db/migration/V017__provision_question_bank.sql");

  @Test
  void everyIdentityVectorIsReproducedByQuestionBankIdentity() {
    assertThat(EVENT.get("identity").size()).isGreaterThanOrEqualTo(3);
    for (JsonNode vec : EVENT.get("identity")) {
      UUID questionId = UUID.fromString(vec.get("questionId").asText());
      int sequence = vec.get("publishSequence").asInt();
      UUID versionId = QuestionBankIdentity.questionVersionId(questionId, sequence);
      assertThat(vec.get("name").asText()).isEqualTo(QuestionBankIdentity.NAMESPACE + ":question-version:" + questionId + ":" + sequence);
      assertThat(versionId.toString()).isEqualTo(vec.get("questionVersionId").asText());
      for (int i = 0; i < vec.get("optionIds").size(); i++) {
        assertThat(QuestionBankIdentity.optionId(versionId, i).toString()).as("option %d", i).isEqualTo(vec.get("optionIds").get(i).asText());
      }
    }
  }

  @Test
  void everyScenarioIsMintedByteForByte() throws Exception {
    assertThat(EVENT.get("scenarios").size()).isEqualTo(3);
    for (JsonNode s : EVENT.get("scenarios")) {
      String name = s.get("name").asText();
      PublishedQuestionVersion v = QuestionBankGoldens.mint(s);
      assertThat((JsonNode) JSON.valueToTree(v.body())).as(name + " body").isEqualTo(s.get("body"));
      assertThat(v.canonicalBody()).as(name + " canonical").isEqualTo(s.get("canonical").asText());
      assertThat(QuestionCanonicalJson.write(JSON.convertValue(s.get("body"), Map.class))).as(name + " canonical of the golden body").isEqualTo(s.get("canonical").asText());
      assertThat(v.contentHash()).as(name + " hash").isEqualTo(s.get("contentHash").asText());
      assertThat((JsonNode) JSON.valueToTree(v.eventPayload())).as(name + " payload").isEqualTo(s.get("payload"));
      // the payload is emitted in the contract member order
      List<String> order = new ArrayList<>();
      s.get("payload").fieldNames().forEachRemaining(order::add);
      assertThat(new ArrayList<>(v.eventPayload().keySet())).as(name + " payload order").isEqualTo(order);
      JsonNode secret = s.get("secret");
      assertThat((JsonNode) JSON.valueToTree(v.answerKey())).as(name + " answer key").isEqualTo(secret.get("answerKey"));
      assertThat(v.rubric() == null ? JSON.nullNode() : v.rubric()).as(name + " rubric").isEqualTo(secret.get("rubric"));
      assertThat(v.unreleasedRationale() == null ? JSON.nullNode() : JSON.valueToTree(v.unreleasedRationale()))
          .as(name + " unreleased rationale")
          .isEqualTo(secret.get("unreleasedRationale"));
    }
  }

  @Test
  void theLifecycleAndTheCommandRolesAreTheGoldenOnes() {
    JsonNode lifecycle = EVENT.get("lifecycle");
    List<Map<String, String>> expected = new ArrayList<>();
    for (JsonNode t : lifecycle.get("transitions")) {
      Map<String, String> m = new LinkedHashMap<>();
      t.fields().forEachRemaining(e -> m.put(e.getKey(), e.getValue().asText()));
      expected.add(m);
    }
    List<Map<String, String>> actual = new ArrayList<>();
    for (QuestionLifecycle.Transition t : QuestionLifecycle.TRANSITIONS) {
      Map<String, String> m = new LinkedHashMap<>();
      m.put("command", t.command().contractName());
      m.put("from", t.from().wire());
      m.put("to", t.to().wire());
      if (t.outcome() != null) m.put("outcome", t.outcome().wire());
      actual.add(m);
    }
    assertThat(actual).isEqualTo(expected);
    assertThat(QuestionLifecycle.CREATE_STATUS.wire()).isEqualTo(lifecycle.get("createStatus").asText());
    Map<String, String> roles = new LinkedHashMap<>();
    for (AuthoringCommand c : AuthoringCommand.values()) roles.put(c.contractName(), c.requiredRole().wire());
    assertThat((JsonNode) JSON.valueToTree(roles)).isEqualTo(lifecycle.get("commandRoles"));
    for (ReviewOutcome o : ReviewOutcome.values()) {
      assertThat(QuestionLifecycle.next(AuthoringCommand.REVIEW, QuestionStatus.REVIEW, o)).isEqualTo(o.nextStatus());
    }
  }

  @Test
  void everyDomainVocabularyIsTheGeneratedContractEnumAndTheV017CheckList() throws Exception {
    String sql = Files.readString(V017);
    assertThat(wires(QuestionStatus.values())).isEqualTo(generated(QuestionBankStatus.values())).isEqualTo(v017(sql, "chk_question_status"));
    assertThat(wires(QuestionSubject.values())).isEqualTo(generated(QuestionBankSubject.values())).isEqualTo(v017(sql, "chk_question_subject"));
    assertThat(wires(QuestionOrigin.values())).isEqualTo(generated(QuestionBankQuestionOrigin.values())).isEqualTo(v017(sql, "chk_question_origin"));
    assertThat(wires(Difficulty.values())).isEqualTo(generated(QuestionBankDifficulty.values())).isEqualTo(v017(sql, "chk_question_version_difficulty"));
    assertThat(wires(RationaleReleasePolicy.values()))
        .isEqualTo(generated(QuestionBankRationaleReleasePolicy.values()))
        .isEqualTo(v017(sql, "chk_question_version_release_policy"));
    assertThat(wires(ReviewOutcome.values())).isEqualTo(generated(QuestionBankReviewOutcome.values())).isEqualTo(v017(sql, "chk_question_review_outcome"));
    assertThat(wires(QuestionBankRole.values())).isEqualTo(v017(sql, "chk_question_bank_role_grant_role"));
    // every failure code maps to a foundation category (the switch is exhaustive over the generated enum)
    for (QuestionBankCommandFailureCode code : QuestionBankCommandFailureCode.values()) {
      assertThat(QuestionBankCommandException.category(code)).as(code.wireValue()).isNotNull();
      assertThat(new QuestionBankCommandException(code, "x").code()).isEqualTo(code.wireValue());
    }
  }

  @Test
  void theDraftRulesAgreeWithTheTypeScriptPredicatesOnEveryGoldenCommand() {
    for (String command : List.of("create", "revise")) {
      for (JsonNode vec : COMMANDS.get("requests").get(command).get("valid")) {
        assertThat(acceptsDraftRequest(vec.get("request"))).as(command + "/" + vec.get("name").asText()).isTrue();
      }
      for (JsonNode vec : COMMANDS.get("requests").get(command).get("rejected")) {
        assertThat(acceptsDraftRequest(vec.get("request"))).as(command + "/" + vec.get("name").asText()).isFalse();
      }
    }
  }

  @Test
  void aDraftRoundTripsThroughItsStoredJsonAndCanonicalizesItsSets() {
    JsonNode draftJson = QuestionBankGoldens.scenario("authored-always-seq1").get("input").get("draft");
    QuestionDraft draft = QuestionDraft.fromJson(draftJson);
    assertThat(QuestionDraft.fromJson(draft.toJson())).isEqualTo(draft);
    assertThat(draft.conceptIds().stream().map(UUID::toString).toList()).isSorted();
    assertThat(draft.examMappings()).isSortedAccordingTo(ExamMapping.CANONICAL_ORDER);
    assertThat(draft.toString()).doesNotContain(draft.stem()).doesNotContain(draft.optionTexts().get(draft.correctOptionPosition()));
  }

  @Test
  void anAuthoredVersionWithoutConceptsAndALateBaselineAreRefused() {
    JsonNode always = QuestionBankGoldens.scenario("authored-always-seq1").get("input").get("draft");
    QuestionDraft noConcepts = QuestionDraft.fromJson(((com.fasterxml.jackson.databind.node.ObjectNode) always.deepCopy()).set("conceptIds", JSON.createArrayNode()));
    assertThatThrownBy(
            () -> PublishedQuestionVersion.mint(UUID.randomUUID(), QuestionSubject.TARIH, QuestionOrigin.AUTHORED, 1, noConcepts, java.time.Instant.EPOCH))
        .isInstanceOfSatisfying(QuestionBankCommandException.class, e -> assertThat(e.failure()).isEqualTo(QuestionBankCommandFailureCode.CONCEPTNOTUSABLE));
    assertThatThrownBy(
            () -> PublishedQuestionVersion.mint(UUID.randomUUID(), QuestionSubject.TARIH, QuestionOrigin.MIGRATION_BASELINE, 2, noConcepts, java.time.Instant.EPOCH))
        .isInstanceOfSatisfying(QuestionBankCommandException.class, e -> assertThat(e.failure()).isEqualTo(QuestionBankCommandFailureCode.VALIDATIONFAILED));
  }

  /** The create / revise request rules the Spring service applies to a JSON request (ids, subject, owners, draft). */
  private static boolean acceptsDraftRequest(JsonNode request) {
    try {
      if (request.has("questionId")) LowerUuids.parse(request.get("questionId").isTextual() ? request.get("questionId").asText() : null, "questionId");
      else return false;
      if (request.has("basedOnRevision")) {
        if (!request.get("basedOnRevision").isIntegralNumber() || request.get("basedOnRevision").asLong() < 1) return false;
      } else {
        if (!request.has("subject")) return false;
        QuestionSubject.fromWire(request.get("subject").asText());
        for (String owner : List.of("unitOwnerId", "domainOwnerId")) {
          LowerUuids.parse(request.has(owner) ? request.get(owner).asText() : null, owner);
        }
      }
      QuestionDraft.fromJson(request.get("draft"));
      return true;
    } catch (QuestionBankCommandException | IllegalArgumentException refused) {
      return false;
    }
  }

  private static List<String> wires(Enum<?>[] values) {
    return Arrays.stream(values)
        .map(
            v -> {
              try {
                return (String) v.getClass().getMethod("wire").invoke(v);
              } catch (ReflectiveOperationException e) {
                throw new IllegalStateException(e);
              }
            })
        .toList();
  }

  private static List<String> generated(Enum<?>[] values) {
    return Arrays.stream(values)
        .map(
            v -> {
              try {
                return (String) v.getClass().getMethod("wireValue").invoke(v);
              } catch (ReflectiveOperationException e) {
                throw new IllegalStateException(e);
              }
            })
        .toList();
  }

  private static List<String> v017(String sql, String constraint) {
    int at = sql.indexOf("CONSTRAINT " + constraint);
    assertThat(at).as("V017 declares " + constraint).isGreaterThanOrEqualTo(0);
    Matcher in = Pattern.compile("IN \\(([^)]*)\\)").matcher(sql.substring(at));
    assertThat(in.find()).as(constraint + " has an IN list").isTrue();
    List<String> values = new ArrayList<>();
    Matcher literal = Pattern.compile("'([^']*)'").matcher(in.group(1));
    while (literal.find()) values.add(literal.group(1));
    return values;
  }
}
