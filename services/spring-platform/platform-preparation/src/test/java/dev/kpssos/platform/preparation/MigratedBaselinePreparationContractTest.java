package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.GetMigratedBaselinePreparationFailureCode;
import dev.kpssos.contracts.generated.GetMigratedBaselinePreparationRequest;
import dev.kpssos.contracts.generated.GetMigratedBaselinePreparationResponse;
import dev.kpssos.contracts.generated.MigratedBaselinePreparationOrigin;
import dev.kpssos.contracts.generated.PreparationOrigin;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.preparation.PreparationRepository.BaselineEvidence;
import dev.kpssos.platform.preparation.PreparationRepository.MapRecord;
import dev.kpssos.platform.preparation.PreparationRepository.PreparationRecord;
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
 * W4-C — the owner's {@code preparation.getMigratedBaselinePreparation} semantics conform to the neutral contract.
 * Golden-vector conformance with every identifier obviously synthetic.
 *
 * <p>The golden vectors are the SAME language-neutral file the TypeScript suite reads
 * ({@code contracts/conformance/preparation.get-migrated-baseline-preparation.v1.golden.json}): Java representation =
 * generated neutral contract = TypeScript interpretation. No network, no Node→Spring call.
 */
class MigratedBaselinePreparationContractTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Path REPO = repoRoot();
  private static final JsonNode VECTORS = readJson(REPO.resolve("contracts/conformance/preparation.get-migrated-baseline-preparation.v1.golden.json"));
  private static final JsonNode SCHEMA = readJson(REPO.resolve("contracts/schema/queries/preparation.get-migrated-baseline-preparation.v1.json"));

  private static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isRegularFile(dir.resolve("contracts/conformance/preparation.get-migrated-baseline-preparation.v1.golden.json"))) return dir;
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
  private static ObjectNode wire(GetMigratedBaselinePreparationResponse response) {
    ObjectNode root = JSON.createObjectNode();
    root.put("userId", response.getUserId());
    root.put("preparationId", response.getPreparationId());
    root.put("origin", response.getOrigin().wireValue());
    return root;
  }

  private static GetMigratedBaselinePreparationResponse parse(JsonNode response) {
    GetMigratedBaselinePreparationResponse out = new GetMigratedBaselinePreparationResponse();
    out.setUserId(response.get("userId").asText());
    out.setPreparationId(response.get("preparationId").asText());
    out.setOrigin(MigratedBaselinePreparationOrigin.fromWire(response.get("origin").asText()));
    return out;
  }

  // ---- success vectors ------------------------------------------------------------------------------------------

  @Test
  void theOwnersMappingProducesExactlyTheGoldenWireForm() {
    for (String name : List.of("valid-baseline", "valid-baseline-second-learner")) {
      JsonNode v = vector(name);
      JsonNode domain = v.get("domain");
      GetMigratedBaselinePreparationResponse produced =
          MigratedBaselinePreparationQuery.toResponse(UUID.fromString(domain.get("userId").asText()), UUID.fromString(domain.get("preparationId").asText()));
      assertThat(wire(produced)).as(name).isEqualTo(v.get("response"));
    }
  }

  @Test
  void theGoldenWireFormParsesBackIntoTheGeneratedContractLosslessly() {
    for (String name : List.of("valid-baseline", "valid-baseline-second-learner")) {
      JsonNode response = vector(name).get("response");
      assertThat(wire(parse(response))).as(name).isEqualTo(response);
    }
  }

  @Test
  void theRequestVectorNamesExactlyTheLearnerTheResponseEchoes() {
    for (String name : List.of("valid-baseline", "valid-baseline-second-learner")) {
      JsonNode v = vector(name);
      assertThat(v.get("request").size()).isEqualTo(1);
      assertThat(v.get("request").get("userId").asText()).isEqualTo(v.get("response").get("userId").asText());
    }
    GetMigratedBaselinePreparationRequest request = new GetMigratedBaselinePreparationRequest();
    request.setUserId(vector("valid-baseline").get("request").get("userId").asText());
    assertThat(request.getUserId()).isEqualTo("00000000-0000-4000-8000-0000000e0001");
  }

  // ---- minimal shape --------------------------------------------------------------------------------------------

  @Test
  void theGeneratedResponseHasExactlyTheFieldsTheContractDeclares_andNothingMore() {
    assertThat(contractFieldsOf(GetMigratedBaselinePreparationResponse.class)).containsExactly("origin", "preparationId", "userId");
    assertThat(contractFieldsOf(GetMigratedBaselinePreparationRequest.class)).containsExactly("userId");
    assertThat(wire(parse(vector("valid-baseline").get("response"))).size()).isEqualTo(3);
  }

  @Test
  void noFullPreparationPointerPinsTimestampsOrMigrationMetadataEverAppearsOnTheWire() {
    for (String name : List.of("valid-baseline", "valid-baseline-second-learner")) {
      String body = vector(name).get("response").toString();
      assertThat(body).doesNotContainIgnoringCase("examVersion").doesNotContainIgnoringCase("curriculumVersion").doesNotContainIgnoringCase("createdAt")
          .doesNotContainIgnoringCase("migratedAt").doesNotContainIgnoringCase("migratedFrom").doesNotContain("kpss-single-user").doesNotContainIgnoringCase("selected")
          .doesNotContain("\"preparation\"").doesNotContain("user_created");
    }
  }

  @Test
  void theOriginIsExactlyOneConstant_theSharedMigrationBaselineValue() {
    assertThat(MigratedBaselinePreparationOrigin.values()).containsExactly(MigratedBaselinePreparationOrigin.MigrationBaseline);
    assertThat(MigratedBaselinePreparationOrigin.MigrationBaseline.wireValue()).isEqualTo("migration_baseline");
    assertThat(MigratedBaselinePreparationOrigin.MigrationBaseline.wireValue()).isEqualTo(PreparationOrigin.MigrationBaseline.wireValue());
    assertThat(SCHEMA.get("$defs").get("MigratedBaselinePreparationOrigin").get("const").asText()).isEqualTo("migration_baseline");
  }

  // ---- typed failures ---------------------------------------------------------------------------------------------

  private static PlatformException failureOf(BaselineEvidence evidence, UUID user) {
    PreparationRepository repo = mock(PreparationRepository.class);
    when(repo.findBaselineEvidence(user)).thenReturn(evidence);
    return org.junit.jupiter.api.Assertions.assertThrows(PlatformException.class, () -> new MigratedBaselinePreparationQuery(repo, BaselineTarget.KPSS_V1).execute(user));
  }

  @Test
  void theOwnersFailuresAreTheGoldenTypedFailuresUnderTheCanonicalTaxonomy() {
    UUID user = UUID.fromString("00000000-0000-4000-8000-0000000e0003");
    BaselineEvidence nothing = new BaselineEvidence(Optional.empty(), List.of(), Optional.empty());
    JsonNode notFound = vector("no-migrated-baseline-preparation").get("failure");
    PlatformException absent = failureOf(nothing, user);
    assertThat(absent.category().name()).isEqualTo(notFound.get("category").asText());
    assertThat(absent.code()).isEqualTo(notFound.get("code").asText());

    UUID id = BaselineTarget.KPSS_V1.baselinePreparationId(user);
    PreparationRecord orphan = new PreparationRecord(id, user, BaselineTarget.KPSS_V1.examVersionId(), BaselineTarget.KPSS_V1.curriculumVersionId(), "migration_baseline", Instant.parse("2026-09-30T12:00:00Z"), BaselineTarget.KPSS_V1.migratedFrom());
    JsonNode violation = vector("migration-baseline-integrity-violation").get("failure");
    PlatformException conflict = failureOf(new BaselineEvidence(Optional.empty(), List.of(orphan), Optional.empty()), user);
    assertThat(conflict.category().name()).isEqualTo(violation.get("category").asText());
    assertThat(conflict.code()).isEqualTo(violation.get("code").asText());
  }

  @Test
  void theFailureCodesAreExactlyTheContractsEnum_andNeverTheSelectedPointersCode() {
    List<String> schemaCodes = new ArrayList<>();
    SCHEMA.get("$defs").get("GetMigratedBaselinePreparationFailureCode").get("enum").forEach(n -> schemaCodes.add(n.asText()));
    List<String> javaCodes = Arrays.stream(GetMigratedBaselinePreparationFailureCode.values()).map(GetMigratedBaselinePreparationFailureCode::wireValue).toList();
    assertThat(javaCodes).isEqualTo(schemaCodes).containsExactly("NO_MIGRATED_BASELINE_PREPARATION", "MIGRATION_BASELINE_INTEGRITY_VIOLATION");
    assertThat(javaCodes).doesNotContain("NO_SELECTED_PREPARATION");
    for (JsonNode v : VECTORS.get("vectors")) {
      if (v.has("failure")) assertThat(schemaCodes).contains(v.get("failure").get("code").asText());
      assertThat(v.has("failure") && v.has("response")).as(v.get("name").asText() + ": a failure is never a success body").isFalse();
    }
    assertThatThrownBy(() -> GetMigratedBaselinePreparationFailureCode.fromWire("NO_SELECTED_PREPARATION")).isInstanceOf(IllegalArgumentException.class);
  }

  // ---- the contract artefact itself --------------------------------------------------------------------------------

  @Test
  void theContractBindsExactlyTheInternalWorkloadOnlyGetRoute() {
    JsonNode xc = SCHEMA.get("x-contract");
    assertThat(xc.get("kind").asText()).isEqualTo("query");
    assertThat(xc.get("name").asText()).isEqualTo("preparation.getMigratedBaselinePreparation");
    assertThat(xc.get("version").asInt()).isEqualTo(1);
    assertThat(xc.get("compatibility").asText()).isEqualTo("tolerant-reader");
    String transport = xc.get("transport").asText();
    assertThat(transport).startsWith("GET /v1/internal/preparation/migrated-baseline?userId=<uuid>");
    assertThat(transport).contains("workload-authenticated callers only").contains("never a browser, BFF or end-user route");
    assertThat(transport).doesNotContain("POST").doesNotContain("PUT").doesNotContain("DELETE").doesNotContain("PATCH");
  }

  @Test
  void theSchemaDeclaresTheMinimalShape() {
    JsonNode defs = SCHEMA.get("$defs");
    assertThat(names(defs.get("GetMigratedBaselinePreparationRequest").get("properties"))).containsExactly("userId");
    assertThat(names(defs.get("GetMigratedBaselinePreparationResponse").get("properties"))).containsExactly("origin", "preparationId", "userId");
    List<String> required = new ArrayList<>();
    defs.get("GetMigratedBaselinePreparationResponse").get("required").forEach(n -> required.add(n.asText()));
    assertThat(required).containsExactlyInAnyOrder("userId", "preparationId", "origin");
  }

  private static TreeSet<String> names(JsonNode object) {
    TreeSet<String> out = new TreeSet<>();
    object.fieldNames().forEachRemaining(out::add);
    return out;
  }

  @Test
  void theExistingPreparationContractsKeepTheirUnboundTransport() throws IOException {
    // W3-OWN-4 (decided 2026-11-11) bound the selected-Preparation transport to its own internal GET — never this route.
    assertThat(readJson(REPO.resolve("contracts/schema/queries/preparation.get-selected-preparation.v1.json")).get("x-contract").get("transport").asText())
        .startsWith("GET /v1/internal/preparation/selected ")
        .doesNotContain("migrated-baseline");
    for (String file : List.of(
        "contracts/schema/queries/preparation.get-preparation.v1.json",
        "contracts/schema/commands/preparation.create-preparation.v1.json")) {
      assertThat(readJson(REPO.resolve(file)).get("x-contract").get("transport").asText()).as(file).startsWith("NOT BOUND");
    }
  }
}
