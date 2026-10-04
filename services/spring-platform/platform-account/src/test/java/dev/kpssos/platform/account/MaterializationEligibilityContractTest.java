package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.contracts.generated.GetMaterializationEligibilityFailureCode;
import dev.kpssos.contracts.generated.GetMaterializationEligibilityRequest;
import dev.kpssos.contracts.generated.GetMaterializationEligibilityResponse;
import dev.kpssos.platform.foundation.error.PlatformException;
import java.io.IOException;
import java.lang.reflect.Modifier;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * W4-G — the owner's {@code account.getMaterializationEligibility} semantics conform to the neutral contract. Golden-vector
 * conformance with every identifier obviously synthetic.
 *
 * <p>The golden vectors are the SAME language-neutral file the TypeScript suite reads
 * ({@code contracts/conformance/account.get-materialization-eligibility.v1.golden.json}): Java representation = generated
 * neutral contract = TypeScript interpretation. No network, no Node→Spring call.
 */
class MaterializationEligibilityContractTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Path REPO = repoRoot();
  private static final JsonNode VECTORS = readJson(REPO.resolve("contracts/conformance/account.get-materialization-eligibility.v1.golden.json"));
  private static final JsonNode SCHEMA = readJson(REPO.resolve("contracts/schema/queries/account.get-materialization-eligibility.v1.json"));

  private static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isRegularFile(dir.resolve("contracts/conformance/account.get-materialization-eligibility.v1.golden.json"))) return dir;
      dir = dir.getParent();
    }
    throw new IllegalStateException("could not locate the repository root (contracts/conformance) from " + Path.of("").toAbsolutePath());
  }

  private static JsonNode readJson(Path file) {
    try {
      return JSON.readTree(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new IllegalStateException(file.toString(), e);
    }
  }

  private static JsonNode vector(String name) {
    for (JsonNode v : VECTORS.get("vectors")) {
      if (name.equals(v.get("name").asText())) return v;
    }
    throw new IllegalStateException("no golden vector named " + name);
  }

  /** The generated bean's field names (from its getters): what the neutral contract says the type IS. */
  private static TreeSet<String> contractFieldsOf(Class<?> type) {
    return Arrays.stream(type.getDeclaredMethods())
        .filter(m -> Modifier.isPublic(m.getModifiers()) && m.getName().startsWith("get") && m.getParameterCount() == 0)
        .map(m -> Character.toLowerCase(m.getName().charAt(3)) + m.getName().substring(4))
        .collect(Collectors.toCollection(TreeSet::new));
  }

  /** The wire form of a generated response. Explicit, so a contract field not handled here fails the field-set test. */
  private static ObjectNode wire(GetMaterializationEligibilityResponse response) {
    ObjectNode root = JSON.createObjectNode();
    root.put("userId", response.getUserId());
    root.put("eligible", response.getEligible());
    return root;
  }

  /** The owner's persisted fixture for a vector: the repository answers as the vector's `domain.standing` says. */
  private static MaterializationEligibilityQuery ownerFor(JsonNode v) {
    UUID user = UUID.fromString(v.get("domain").get("userId").asText());
    JsonNode standing = v.get("domain").get("standing");
    AccountStandingRepository repo = mock(AccountStandingRepository.class);
    Optional<AccountStanding> row =
        standing.isNull()
            ? Optional.empty()
            : Optional.of(new AccountStanding(user, AccountStandingState.fromWire(standing.asText()), 7, Instant.parse("2026-09-30T12:00:00Z"), Instant.parse("2026-09-30T12:00:00Z")));
    when(repo.findByUserId(user)).thenReturn(row);
    return new MaterializationEligibilityQuery(repo, MaterializationEligibilityPolicy.standard());
  }

  private static List<JsonNode> vectorsWhere(String field) {
    List<JsonNode> out = new ArrayList<>();
    for (JsonNode v : VECTORS.get("vectors")) if (v.has(field)) out.add(v);
    return out;
  }

  // ---- success vectors ------------------------------------------------------------------------------------------------

  @Test
  void theOwnersAnswerForEverySuccessVectorIsExactlyTheGoldenWireForm() {
    assertThat(vectorsWhere("response")).hasSizeGreaterThanOrEqualTo(2);
    for (JsonNode v : vectorsWhere("response")) {
      UUID user = UUID.fromString(v.get("request").get("userId").asText());
      assertThat(wire(ownerFor(v).execute(user))).as(v.get("name").asText()).isEqualTo(v.get("response"));
    }
  }

  @Test
  void theStandingOfTheOwnersFixtureNeverAppearsOnTheWire() {
    for (JsonNode v : vectorsWhere("response")) {
      UUID user = UUID.fromString(v.get("request").get("userId").asText());
      String body = wire(ownerFor(v).execute(user)).toString();
      assertThat(body).as(v.get("name").asText()).doesNotContain(v.get("domain").get("standing").asText()).doesNotContain("standing").doesNotContain("statusVersion").doesNotContain("Version");
    }
  }

  @Test
  void theGoldenWireFormParsesBackIntoTheGeneratedContractLosslessly() {
    for (JsonNode v : vectorsWhere("response")) {
      GetMaterializationEligibilityResponse parsed = new GetMaterializationEligibilityResponse();
      parsed.setUserId(v.get("response").get("userId").asText());
      parsed.setEligible(v.get("response").get("eligible").asBoolean());
      assertThat(wire(parsed)).as(v.get("name").asText()).isEqualTo(v.get("response"));
    }
  }

  @Test
  void theRequestVectorNamesExactlyTheLearnerTheResponseEchoes() {
    for (JsonNode v : vectorsWhere("response")) {
      assertThat(v.get("request").size()).isEqualTo(1);
      assertThat(v.get("request").get("userId").asText()).isEqualTo(v.get("response").get("userId").asText());
    }
    GetMaterializationEligibilityRequest request = new GetMaterializationEligibilityRequest();
    request.setUserId(vector("eligible-active").get("request").get("userId").asText());
    assertThat(request.getUserId()).isEqualTo("00000000-0000-4000-8000-0000000a0001");
  }

  // ---- minimal shape --------------------------------------------------------------------------------------------------

  @Test
  void theGeneratedResponseHasExactlyTheFieldsTheContractDeclares_andNothingMore() {
    assertThat(contractFieldsOf(GetMaterializationEligibilityResponse.class)).containsExactly("eligible", "userId");
    assertThat(contractFieldsOf(GetMaterializationEligibilityRequest.class)).containsExactly("userId");
    assertThat(wire(MaterializationEligibilityQuery.toResponse(UUID.fromString("00000000-0000-4000-8000-0000000a0001"))).size()).isEqualTo(2);
  }

  @Test
  void noStandingStatusVersionTimestampOrMetadataEverAppearsOnTheWire() {
    for (JsonNode v : vectorsWhere("response")) {
      String body = v.get("response").toString();
      assertThat(body)
          .doesNotContainIgnoringCase("standing")
          .doesNotContainIgnoringCase("statusVersion")
          .doesNotContainIgnoringCase("createdAt")
          .doesNotContainIgnoringCase("updatedAt")
          .doesNotContainIgnoringCase("email")
          .doesNotContainIgnoringCase("reason")
          .doesNotContain("pending_deletion")
          .doesNotContain("terminated");
    }
  }

  // ---- typed failures ---------------------------------------------------------------------------------------------------

  @Test
  void theOwnersRefusalForEveryFailureVectorIsTheGoldenTypedFailureUnderTheCanonicalTaxonomy() {
    assertThat(vectorsWhere("failure")).hasSizeGreaterThanOrEqualTo(3);
    for (JsonNode v : vectorsWhere("failure")) {
      UUID user = UUID.fromString(v.get("request").get("userId").asText());
      PlatformException e = org.junit.jupiter.api.Assertions.assertThrows(PlatformException.class, () -> ownerFor(v).execute(user));
      assertThat(e.category().name()).as(v.get("name").asText()).isEqualTo(v.get("failure").get("category").asText());
      assertThat(e.code()).as(v.get("name").asText()).isEqualTo(v.get("failure").get("code").asText());
    }
  }

  @Test
  void everyAccountStandingValueIsCoveredByExactlyOneVector_plusTheAbsentStanding() {
    List<String> covered = new ArrayList<>();
    for (JsonNode v : VECTORS.get("vectors")) covered.add(v.get("domain").get("standing").isNull() ? "<none>" : v.get("domain").get("standing").asText());
    List<String> expected = new ArrayList<>(Arrays.stream(AccountStandingState.values()).map(AccountStandingState::wireValue).toList());
    expected.add("<none>");
    assertThat(covered).containsExactlyInAnyOrderElementsOf(expected);
  }

  @Test
  void theTwoDeletionStatesProduceTheIdenticalFailure_andAMissingStandingADifferentOne() {
    JsonNode pending = vector("not-eligible-pending-deletion").get("failure");
    JsonNode terminated = vector("not-eligible-terminated").get("failure");
    JsonNode missing = vector("eligibility-not-established").get("failure");
    assertThat(pending).isEqualTo(terminated);
    assertThat(missing).isNotEqualTo(pending);
  }

  @Test
  void theFailureCodesAreExactlyTheContractsEnum() {
    List<String> schemaCodes = new ArrayList<>();
    SCHEMA.get("$defs").get("GetMaterializationEligibilityFailureCode").get("enum").forEach(n -> schemaCodes.add(n.asText()));
    List<String> javaCodes = Arrays.stream(GetMaterializationEligibilityFailureCode.values()).map(GetMaterializationEligibilityFailureCode::wireValue).toList();
    assertThat(javaCodes).isEqualTo(schemaCodes).containsExactly("MATERIALIZATION_NOT_ELIGIBLE", "MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED");
    for (JsonNode v : VECTORS.get("vectors")) {
      if (v.has("failure")) assertThat(schemaCodes).contains(v.get("failure").get("code").asText());
      assertThat(v.has("failure") && v.has("response")).as(v.get("name").asText() + ": a failure is never a success body").isFalse();
    }
    assertThatThrownBy(() -> GetMaterializationEligibilityFailureCode.fromWire("NOT_A_CODE")).isInstanceOf(IllegalArgumentException.class);
  }

  // ---- the contract artefact itself ------------------------------------------------------------------------------------------

  @Test
  void theContractBindsExactlyTheInternalWorkloadOnlyGetRoute() {
    JsonNode xc = SCHEMA.get("x-contract");
    assertThat(xc.get("kind").asText()).isEqualTo("query");
    assertThat(xc.get("name").asText()).isEqualTo("account.getMaterializationEligibility");
    assertThat(xc.get("version").asInt()).isEqualTo(1);
    assertThat(xc.get("compatibility").asText()).isEqualTo("tolerant-reader");
    String transport = xc.get("transport").asText();
    assertThat(transport).startsWith("GET /v1/internal/account-lifecycle/materialization-eligibility?userId=<uuid>");
    assertThat(transport).contains("workload-authenticated callers only").contains("only the explicitly allowlisted Read API workload").contains("never a browser, BFF or end-user route");
    assertThat(transport).doesNotContain("POST").doesNotContain("PUT").doesNotContain("DELETE").doesNotContain("PATCH");
  }

  @Test
  void theSchemaDeclaresTheMinimalShape() {
    JsonNode defs = SCHEMA.get("$defs");
    assertThat(names(defs.get("GetMaterializationEligibilityRequest").get("properties"))).containsExactly("userId");
    assertThat(names(defs.get("GetMaterializationEligibilityResponse").get("properties"))).containsExactly("eligible", "userId");
    List<String> required = new ArrayList<>();
    defs.get("GetMaterializationEligibilityResponse").get("required").forEach(n -> required.add(n.asText()));
    assertThat(required).containsExactlyInAnyOrder("userId", "eligible");
    assertThat(defs.get("GetMaterializationEligibilityResponse").get("properties").get("eligible").get("const").asBoolean()).isTrue();
  }

  private static TreeSet<String> names(JsonNode object) {
    TreeSet<String> out = new TreeSet<>();
    object.fieldNames().forEachRemaining(out::add);
    return out;
  }

  @Test
  void theExistingAccountCommandContractsKeepTheirTransportUntouched() throws IOException {
    for (String file : List.of(
        "contracts/schema/commands/account.suspend.v1.json",
        "contracts/schema/commands/account.request-deletion.v1.json",
        "contracts/schema/commands/account.reactivate.v1.json")) {
      String transport = readJson(REPO.resolve(file)).get("x-contract").get("transport").asText();
      assertThat(transport).as(file).doesNotContain("materialization-eligibility");
    }
  }
}
