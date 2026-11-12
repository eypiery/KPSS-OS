package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.GetSelectedPreparationFailureCode;
import dev.kpssos.contracts.generated.GetSelectedPreparationRequest;
import dev.kpssos.contracts.generated.GetSelectedPreparationResponse;
import dev.kpssos.contracts.generated.PreparationOrigin;
import dev.kpssos.platform.foundation.error.ApiError;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.error.UnauthenticatedException;
import java.io.IOException;
import java.lang.reflect.Method;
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
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * W3-F — the accepted W3-D selected-Preparation semantics conform to the neutral
 * {@code preparation.getSelectedPreparation} contract. Pure mapping + golden-vector conformance: there is no
 * controller, route, client or transport in play, and every identifier is obviously synthetic.
 *
 * <p>The golden vectors are the SAME language-neutral file the TypeScript suite reads
 * ({@code contracts/conformance/preparation.get-selected-preparation.v1.golden.json}): Java representation =
 * generated neutral contract = TypeScript interpretation.
 */
class SelectedPreparationContractTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Path REPO = repoRoot();
  private static final JsonNode VECTORS = readJson(REPO.resolve("contracts/conformance/preparation.get-selected-preparation.v1.golden.json"));
  private static final JsonNode SCHEMA = readJson(REPO.resolve("contracts/schema/queries/preparation.get-selected-preparation.v1.json"));

  // ---- helpers ------------------------------------------------------------------------------------------

  private static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isRegularFile(dir.resolve("contracts/conformance/preparation.get-selected-preparation.v1.golden.json"))) return dir;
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

  /** The accepted domain Preparation, exactly as the golden vector's {@code domain} section states it. */
  private static Preparation domainOf(JsonNode d) {
    UUID id = UUID.fromString(d.get("id").asText());
    UUID user = UUID.fromString(d.get("userId").asText());
    UUID exam = UUID.fromString(d.get("examVersionId").asText());
    UUID curriculum = UUID.fromString(d.get("curriculumVersionId").asText());
    Instant createdAt = Instant.parse(d.get("createdAt").asText());
    return "migration_baseline".equals(d.get("origin").asText())
        ? Preparation.migrationBaseline(id, user, exam, curriculum, createdAt, d.get("migratedFrom").asText())
        : Preparation.userCreated(id, user, exam, curriculum, createdAt);
  }

  /** The generated bean's field names (from its getters): what the neutral contract says a Preparation IS. */
  private static TreeSet<String> contractFieldsOf(Class<?> type) {
    return Arrays.stream(type.getDeclaredMethods())
        .filter(m -> Modifier.isPublic(m.getModifiers()) && m.getName().startsWith("get") && m.getParameterCount() == 0)
        .map(m -> Character.toLowerCase(m.getName().charAt(3)) + m.getName().substring(4))
        .collect(Collectors.toCollection(TreeSet::new));
  }

  /**
   * The wire form of a generated response (the contract's JSON shape). Explicit, so a field added to the
   * contract but not handled here fails {@link #the_wire_form_has_exactly_the_fields_the_generated_contract_declares}.
   */
  private static ObjectNode wire(GetSelectedPreparationResponse response) {
    dev.kpssos.contracts.generated.Preparation p = response.getPreparation();
    ObjectNode preparation = JSON.createObjectNode();
    preparation.put("id", p.getId());
    preparation.put("userId", p.getUserId());
    preparation.put("examVersionId", p.getExamVersionId());
    preparation.put("curriculumVersionId", p.getCurriculumVersionId());
    preparation.put("origin", p.getOrigin().wireValue());
    preparation.put("createdAt", p.getCreatedAt());
    ObjectNode root = JSON.createObjectNode();
    root.set("preparation", preparation);
    return root;
  }

  /** The generated response parsed back FROM the golden wire form. */
  private static GetSelectedPreparationResponse parse(JsonNode response) {
    JsonNode p = response.get("preparation");
    dev.kpssos.contracts.generated.Preparation bean = new dev.kpssos.contracts.generated.Preparation();
    bean.setId(p.get("id").asText());
    bean.setUserId(p.get("userId").asText());
    bean.setExamVersionId(p.get("examVersionId").asText());
    bean.setCurriculumVersionId(p.get("curriculumVersionId").asText());
    bean.setOrigin(PreparationOrigin.fromWire(p.get("origin").asText()));
    bean.setCreatedAt(p.get("createdAt").asText());
    GetSelectedPreparationResponse out = new GetSelectedPreparationResponse();
    out.setPreparation(bean);
    return out;
  }

  private static final UUID EXAM = UUID.fromString("00000000-0000-4000-8000-0000000a00f1");
  private static final UUID CURRICULUM = UUID.fromString("00000000-0000-4000-8000-0000000b00f1");
  private static final Instant NOW = Instant.parse("2026-09-30T12:00:00Z");

  private static Preparation preparationOf(UUID user) {
    return Preparation.userCreated(UUID.randomUUID(), user, EXAM, CURRICULUM, NOW);
  }

  // ---- request: no client-controlled identity ------------------------------------------------------------

  @Test
  void the_request_type_carries_no_field_at_all_so_there_is_nothing_to_impersonate_with() {
    Class<?> request = GetSelectedPreparationRequest.class;

    assertThat(request.getDeclaredFields()).as("no field").isEmpty();
    assertThat(Arrays.stream(request.getDeclaredMethods()).filter(m -> !m.isSynthetic()).toList()).as("no accessor").isEmpty();
    assertThat(contractFieldsOf(request)).isEmpty();
  }

  /**
   * Structural only — Java has no JSON Schema validator in this module. The RUNTIME proof that every extra key is
   * rejected is the TypeScript suite, which runs the actual compiled Ajv validator against hostile payloads; this test
   * pins that the schema Java conforms to is the CLOSED, exact-empty one (an open empty object would accept any key).
   */
  @Test
  void the_neutral_schema_request_is_closed_and_declares_no_property_and_no_requirement() {
    JsonNode request = SCHEMA.get("$defs").get("GetSelectedPreparationRequest");

    assertThat(request.get("properties").size()).isZero();
    assertThat(request.get("required").size()).isZero();
    assertThat(request.has("additionalProperties")).as("explicitly closed").isTrue();
    assertThat(request.get("additionalProperties").isBoolean() && !request.get("additionalProperties").asBoolean())
        .as("additionalProperties must be exactly false")
        .isTrue();
  }

  @Test
  void the_query_entry_point_takes_the_authenticated_principal_as_a_uuid_and_nothing_else() {
    List<Method> publicEntryPoints =
        Arrays.stream(SelectedPreparationQuery.class.getDeclaredMethods()).filter(m -> Modifier.isPublic(m.getModifiers()) && m.getName().equals("execute")).toList();

    assertThat(publicEntryPoints).hasSize(1);
    assertThat(publicEntryPoints.get(0).getParameterTypes()).as("a UUID principal — no token, header or request object").containsExactly(UUID.class);
  }

  // ---- response maps losslessly, vector by vector -----------------------------------------------------------

  @Test
  void the_user_created_preparation_maps_to_exactly_the_golden_wire_response() {
    JsonNode v = vector("selected-user-created");

    GetSelectedPreparationResponse mapped = SelectedPreparationQuery.toResponse(domainOf(v.get("domain")));

    assertThat(wire(mapped)).isEqualTo(v.get("response"));
  }

  @Test
  void a_second_distinct_migration_baseline_preparation_also_matches_so_no_field_is_hard_coded() {
    JsonNode a = vector("selected-user-created");
    JsonNode b = vector("selected-migration-baseline-distinct");

    ObjectNode wireA = wire(SelectedPreparationQuery.toResponse(domainOf(a.get("domain"))));
    ObjectNode wireB = wire(SelectedPreparationQuery.toResponse(domainOf(b.get("domain"))));

    assertThat(wireB).isEqualTo(b.get("response"));
    for (String field : List.of("id", "userId", "examVersionId", "curriculumVersionId", "origin", "createdAt")) {
      assertThat(wireB.get("preparation").get(field)).as("field %s differs between the two vectors", field).isNotEqualTo(wireA.get("preparation").get(field));
    }
  }

  @Test
  void every_contract_field_is_preserved_individually() {
    for (String name : List.of("selected-user-created", "selected-migration-baseline-distinct")) {
      JsonNode d = vector(name).get("domain");
      Preparation domain = domainOf(d);

      dev.kpssos.contracts.generated.Preparation wire = SelectedPreparationQuery.toResponse(domain).getPreparation();

      assertThat(wire.getId()).as(name).isEqualTo(d.get("id").asText());
      assertThat(wire.getUserId()).as(name).isEqualTo(d.get("userId").asText());
      assertThat(wire.getExamVersionId()).as("examVersionId preserved").isEqualTo(d.get("examVersionId").asText());
      assertThat(wire.getCurriculumVersionId()).as("curriculumVersionId preserved").isEqualTo(d.get("curriculumVersionId").asText());
      assertThat(wire.getOrigin()).as("origin preserved").isEqualTo(domain.origin());
      assertThat(wire.getOrigin().wireValue()).isEqualTo(d.get("origin").asText());
      assertThat(wire.getCreatedAt()).as("createdAt preserved deterministically").isEqualTo(d.get("createdAt").asText());
    }
  }

  @Test
  void createdAt_is_the_canonical_instant_text_and_round_trips_without_loss() {
    for (String name : List.of("selected-user-created", "selected-migration-baseline-distinct")) {
      String text = vector(name).get("domain").get("createdAt").asText();

      assertThat(Instant.parse(text).toString()).as("the vector uses the canonical Instant text").isEqualTo(text);
    }
  }

  @Test
  void the_golden_wire_response_parses_into_the_generated_bean_equal_to_the_mapper_output() {
    for (String name : List.of("selected-user-created", "selected-migration-baseline-distinct")) {
      JsonNode v = vector(name);

      GetSelectedPreparationResponse fromWire = parse(v.get("response"));
      GetSelectedPreparationResponse fromDomain = SelectedPreparationQuery.toResponse(domainOf(v.get("domain")));

      assertThat(wire(fromWire)).as(name).isEqualTo(wire(fromDomain));
    }
  }

  @Test
  void the_wire_form_has_exactly_the_fields_the_generated_contract_declares() {
    // a field added to the neutral contract must be handled here; a field smuggled into the mapper must not exist
    assertThat(contractFieldsOf(GetSelectedPreparationResponse.class)).containsExactly("preparation");
    assertThat(contractFieldsOf(dev.kpssos.contracts.generated.Preparation.class))
        .containsExactly("createdAt", "curriculumVersionId", "examVersionId", "id", "origin", "userId");
    ObjectNode wire = wire(SelectedPreparationQuery.toResponse(domainOf(vector("selected-user-created").get("domain"))));
    assertThat(new TreeSet<>(iteratorToList(wire.get("preparation").fieldNames())))
        .isEqualTo(contractFieldsOf(dev.kpssos.contracts.generated.Preparation.class));
  }

  @Test
  void migration_provenance_is_a_domain_detail_and_never_leaks_into_the_neutral_response() {
    Preparation baseline = domainOf(vector("selected-migration-baseline-distinct").get("domain"));
    assertThat(baseline.migration()).isNotNull();

    String json = wire(SelectedPreparationQuery.toResponse(baseline)).toString();

    assertThat(json).doesNotContain("migratedFrom").doesNotContain("kpss-single-user-v1").doesNotContain("migratedAt");
  }

  private static List<String> iteratorToList(java.util.Iterator<String> it) {
    List<String> out = new ArrayList<>();
    it.forEachRemaining(out::add);
    return out;
  }

  // ---- typed failure ------------------------------------------------------------------------------------------------

  @Test
  void no_selected_preparation_maps_to_not_found_with_the_contract_failure_code() {
    JsonNode failure = vector("no-selected-preparation").get("failure");

    PlatformException mapped = SelectedPreparationQuery.toFailure(new NoSelectedPreparationException("the user has no resolvable selected Preparation"));

    assertThat(mapped.category()).isEqualTo(ErrorCategory.NOT_FOUND);
    assertThat(mapped.category().name()).isEqualTo(failure.get("category").asText());
    assertThat(mapped.code()).isEqualTo(failure.get("code").asText());
    assertThat(mapped.code()).isEqualTo(GetSelectedPreparationFailureCode.NOSELECTEDPREPARATION.wireValue());
    assertThat(mapped.code()).isEqualTo(SelectedPreparationQuery.NO_SELECTED_PREPARATION);
  }

  @Test
  void the_contract_failure_code_enum_is_exactly_the_one_typed_failure() {
    assertThat(GetSelectedPreparationFailureCode.values()).containsExactly(GetSelectedPreparationFailureCode.NOSELECTEDPREPARATION);
    assertThat(GetSelectedPreparationFailureCode.fromWire("NO_SELECTED_PREPARATION")).isEqualTo(GetSelectedPreparationFailureCode.NOSELECTEDPREPARATION);
    assertThatThrownBy(() -> GetSelectedPreparationFailureCode.fromWire("FIRST_PREPARATION")).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void the_typed_failure_reaches_the_canonical_error_body_with_the_vector_code_and_category() {
    JsonNode failure = vector("no-selected-preparation").get("failure");

    ApiError body = ApiError.of(SelectedPreparationQuery.toFailure(new NoSelectedPreparationException("x")), "req-synthetic-1");

    assertThat(body.code()).isEqualTo(failure.get("code").asText());
    assertThat(body.category()).isEqualTo(failure.get("category").asText());
    assertThat(body.details()).as("no id or business payload in the error").isNull();
    assertThat(body.message()).doesNotContainPattern("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}");
  }

  @Test
  void the_failure_is_never_an_empty_success_a_fallback_or_a_different_category() {
    SelectedPreparationResolver none = userId -> {
      throw new NoSelectedPreparationException("none");
    };

    assertThatThrownBy(() -> new SelectedPreparationQuery(none).execute(UUID.randomUUID()))
        .isInstanceOfSatisfying(
            PlatformException.class,
            e -> {
              assertThat(e.category()).isEqualTo(ErrorCategory.NOT_FOUND);
              assertThat(e.code()).isEqualTo("NO_SELECTED_PREPARATION");
            });
  }

  @Test
  void a_missing_principal_is_unauthenticated_not_no_selected_preparation() {
    SelectedPreparationQuery query = new SelectedPreparationQuery(userId -> preparationOf(userId));

    assertThatThrownBy(() -> query.execute(null)).isInstanceOf(UnauthenticatedException.class);
  }

  // ---- ownership: through accepted W3-D domain/service behaviour -----------------------------------------------

  @Test
  void two_users_each_resolve_only_their_own_selected_preparation_through_the_real_adapter() {
    PreparationRepository repo = mock(PreparationRepository.class);
    Preparation a = preparationOf(SyntheticLearners.U1);
    Preparation b = preparationOf(SyntheticLearners.U2);
    when(repo.findSelectedPreparation(SyntheticLearners.U1)).thenReturn(Optional.of(a));
    when(repo.findSelectedPreparation(SyntheticLearners.U2)).thenReturn(Optional.of(b));
    SelectedPreparationQuery query = new SelectedPreparationQuery(new PreparationCompatibilityAdapter(repo));

    GetSelectedPreparationResponse forA = query.execute(SyntheticLearners.U1);
    GetSelectedPreparationResponse forB = query.execute(SyntheticLearners.U2);

    assertThat(forA.getPreparation().getUserId()).isEqualTo(SyntheticLearners.U1.toString());
    assertThat(forA.getPreparation().getId()).isEqualTo(a.id().toString());
    assertThat(forB.getPreparation().getUserId()).isEqualTo(SyntheticLearners.U2.toString());
    assertThat(forB.getPreparation().getId()).isEqualTo(b.id().toString());
    assertThat(forA.getPreparation().getId()).isNotEqualTo(forB.getPreparation().getId());
  }

  @Test
  void a_defective_repository_handing_over_another_users_preparation_yields_the_typed_failure_not_a_leak() {
    PreparationRepository repo = mock(PreparationRepository.class);
    Preparation someoneElses = preparationOf(SyntheticLearners.U2);
    when(repo.findSelectedPreparation(SyntheticLearners.U1)).thenReturn(Optional.of(someoneElses));
    SelectedPreparationQuery query = new SelectedPreparationQuery(new PreparationCompatibilityAdapter(repo));

    assertThatThrownBy(() -> query.execute(SyntheticLearners.U1))
        .isInstanceOfSatisfying(PlatformException.class, e -> assertThat(e.code()).isEqualTo("NO_SELECTED_PREPARATION"))
        .satisfies(e -> assertThat(e.getMessage()).doesNotContain(someoneElses.id().toString()).doesNotContain(SyntheticLearners.U2.toString()));
  }

  /** The query's own defence in depth: even a DEFECTIVE resolver can never make it hand out another user's Preparation. */
  @Test
  void a_defective_resolver_returning_another_users_preparation_is_refused_by_the_query_itself() {
    Preparation someoneElses = preparationOf(SyntheticLearners.U2);
    SelectedPreparationResolver defective = userId -> someoneElses;
    SelectedPreparationQuery query = new SelectedPreparationQuery(defective);

    assertThatThrownBy(() -> query.execute(SyntheticLearners.U1))
        .isInstanceOfSatisfying(PlatformException.class, e -> assertThat(e.category()).isEqualTo(ErrorCategory.NOT_FOUND))
        .satisfies(e -> assertThat(e.getMessage()).doesNotContain(someoneElses.id().toString()));
  }

  @Test
  void no_pointer_never_falls_back_to_the_deterministic_baseline_or_any_listed_preparation() {
    PreparationRepository repo = mock(PreparationRepository.class);
    when(repo.findSelectedPreparation(SyntheticLearners.U1)).thenReturn(Optional.empty());
    when(repo.findMigratedPreparationId(SyntheticLearners.U1)).thenReturn(Optional.of(UUID.randomUUID())); // a baseline EXISTS
    SelectedPreparationQuery query = new SelectedPreparationQuery(new PreparationCompatibilityAdapter(repo));

    assertThatThrownBy(() -> query.execute(SyntheticLearners.U1)).isInstanceOfSatisfying(PlatformException.class, e -> assertThat(e.code()).isEqualTo("NO_SELECTED_PREPARATION"));

    verify(repo, never()).findMigratedPreparationId(any());
    verify(repo, never()).findById(any());
  }

  // ---- transport bound to exactly the one internal GET (W3-OWN-4); nothing else exposes the query ------------------

  @Test
  void the_contract_transport_is_bound_to_exactly_the_one_internal_get() {
    String transport = SCHEMA.get("x-contract").get("transport").asText();

    assertThat(transport).startsWith("GET /v1/internal/preparation/selected — internal only");
    assertThat(transport).contains("caller `core`").contains("delegated end user").contains("exact-empty");
    assertThat(transport).contains("NO_SELECTED_PREPARATION -> NOT_FOUND").contains("W3-OWN-4");
    assertThat(transport).doesNotContain("POST").doesNotContain("PUT").doesNotContain("DELETE").doesNotContain("PATCH");
    assertThat(transport).doesNotContain("userId=").doesNotContain("x-user-id");
    assertThat(SCHEMA.get("x-contract").get("kind").asText()).isEqualTo("query");
    assertThat(SCHEMA.get("x-contract").get("name").asText()).isEqualTo("preparation.getSelectedPreparation");
  }

  @Test
  void the_preparation_module_main_sources_contain_no_controller_client_or_network_surface() throws IOException {
    Pattern forbidden =
        Pattern.compile(
            "@RestController|@Controller\\b|@RequestMapping|@GetMapping|@PostMapping|RestClient|WebClient|RestTemplate|HttpClient|java\\.net\\.http|HttpURLConnection|OkHttp|@FeignClient");
    Path main = REPO.resolve("services/spring-platform/platform-preparation/src/main/java");
    List<String> offenders = new ArrayList<>();
    try (Stream<Path> files = Files.walk(main)) {
      for (Path file : (Iterable<Path>) files.filter(p -> p.toString().endsWith(".java"))::iterator) {
        if (forbidden.matcher(Files.readString(file, StandardCharsets.UTF_8)).find()) offenders.add(main.relativize(file).toString());
      }
    }

    assertThat(offenders).isEmpty();
  }

  /**
   * W3-F shipped the query with NO runtime bean (transport not bound). Wave 3 gap S3 binds exactly ONE transport, so the
   * fence now pins that binding instead of its absence: the module registers the query once, and the ONLY main source
   * outside this module that names it is the fenced platform-app {@code SelectedPreparationController}
   * (whose shape is pinned by {@code PreparationTransportFenceTest} / {@code SelectedPreparationTransportIT}).
   */
  @Test
  void the_query_is_registered_once_and_bound_by_exactly_one_fenced_transport() throws IOException {
    String module = Files.readString(REPO.resolve("services/spring-platform/platform-preparation/src/main/java/dev/kpssos/platform/preparation/PreparationModule.java"), StandardCharsets.UTF_8);
    assertThat(module.indexOf("new SelectedPreparationQuery(")).isGreaterThanOrEqualTo(0);
    assertThat(module.indexOf("new SelectedPreparationQuery(")).isEqualTo(module.lastIndexOf("new SelectedPreparationQuery("));

    List<String> users = new ArrayList<>();
    for (String module2 : List.of("platform-app", "platform-account", "platform-curriculum", "platform-exam-catalog", "platform-foundation")) {
      Path main = REPO.resolve("services/spring-platform/" + module2 + "/src/main/java");
      if (!Files.isDirectory(main)) continue;
      try (Stream<Path> files = Files.walk(main)) {
        for (Path file : (Iterable<Path>) files.filter(p -> p.toString().endsWith(".java"))::iterator) {
          if (Files.readString(file, StandardCharsets.UTF_8).contains("SelectedPreparationQuery")) users.add(file.getFileName().toString());
        }
      }
    }
    assertThat(users).containsExactly("SelectedPreparationController.java");
  }

  @Test
  void only_the_mapping_class_touches_the_generated_selected_preparation_types() throws IOException {
    Path main = REPO.resolve("services/spring-platform/platform-preparation/src/main/java");
    List<String> users = new ArrayList<>();
    try (Stream<Path> files = Files.walk(main)) {
      for (Path file : (Iterable<Path>) files.filter(p -> p.toString().endsWith(".java"))::iterator) {
        if (Files.readString(file, StandardCharsets.UTF_8).contains("GetSelectedPreparation")) users.add(file.getFileName().toString());
      }
    }

    assertThat(users).containsExactly("SelectedPreparationQuery.java");
  }
}
