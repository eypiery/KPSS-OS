package dev.kpssos.platform;

import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;

/**
 * W4-G — the structural (non-ArchUnit-engine) half of the materialization-eligibility transport fence. Kept in its OWN
 * class because a class annotated {@code @AnalyzeClasses} runs on the ArchUnit engine, which never executes plain
 * {@code @Test} methods. The ArchUnit rules live in {@link AccountMaterializationTransportFenceTest}.
 *
 * <p>Every check is non-vacuous: each one first asserts that what it scans actually exists, so a moved or renamed file
 * fails the test instead of letting it pass over nothing.
 */
class AccountMaterializationTransportStructureTest {

  private static final String CONTROLLER = "platform-app/src/main/java/dev/kpssos/platform/app/account/MaterializationEligibilityController.java";
  private static final String POLICY = "platform-app/src/main/java/dev/kpssos/platform/app/account/MaterializationEligibilityCallerPolicy.java";
  private static final String ROUTE = "/v1/internal/account-lifecycle/materialization-eligibility";

  // ---- ONE new route, ONE new controller ---------------------------------------------------------------------------------

  /** Exactly one controller was added for Account Lifecycle, and it is in the application module's account package. */
  @Test
  void theOnlyControllerForAccountLifecycleIsTheOneEligibilityAdapter() {
    Set<String> controllers =
        new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("dev.kpssos.platform")
            .stream()
            .filter(c -> c.isAnnotatedWith(org.springframework.web.bind.annotation.RestController.class) || c.isAnnotatedWith(org.springframework.stereotype.Controller.class))
            .map(JavaClass::getName)
            .filter(n -> n.contains(".account.") || n.toLowerCase().contains("account"))
            .collect(Collectors.toCollection(TreeSet::new));

    assertThat(controllers).containsExactly("dev.kpssos.platform.app.account.MaterializationEligibilityController");
  }

  /** The adapter package holds exactly the controller and its caller policy — no second endpoint, helper or DTO. */
  @Test
  void theAccountTransportPackageHoldsExactlyTheControllerAndItsCallerPolicy() throws IOException {
    Path dir = locate("platform-app/src/main/java/dev/kpssos/platform/app/account");
    try (var files = Files.list(dir)) {
      List<String> names = files.map(f -> f.getFileName().toString()).sorted().toList();
      assertThat(names).containsExactly("MaterializationEligibilityCallerPolicy.java", "MaterializationEligibilityController.java");
    }
  }

  /** The route is bound exactly once in the whole platform, as a GET, and carries no write verb. */
  @Test
  void theRouteIsBoundExactlyOnce_asAGet_andNoPublicCounterpartExists() throws IOException {
    Path springRoot = locate("platform-app").getParent(); // services/spring-platform
    List<Path> sources;
    try (var files = Files.walk(springRoot)) {
      sources =
          files
              .filter(f -> f.toString().endsWith(".java"))
              .filter(f -> f.toString().replace(java.io.File.separatorChar, '/').contains("/src/main/java/"))
              .toList();
    }
    assertThat(sources).isNotEmpty();

    int routeLiterals = 0;
    int accountLifecyclePathLiterals = 0;
    for (Path source : sources) {
      String code = stripComments(Files.readString(source));
      routeLiterals += count(code, Pattern.quote(ROUTE));
      accountLifecyclePathLiterals += count(code, "\"/[^\"]*account-lifecycle[^\"]*\"");
      assertThat(count(code, "materialization-eligibility")).as(source + " must not bind the route a second time").isLessThanOrEqualTo(source.toString().endsWith("MaterializationEligibilityController.java") ? 1 : 0);
    }
    assertThat(routeLiterals).isEqualTo(1);
    assertThat(accountLifecyclePathLiterals).isEqualTo(1);

    String controller = stripComments(Files.readString(locate(CONTROLLER)));
    assertThat(count(controller, "@GetMapping")).isEqualTo(1);
    assertThat(controller).doesNotContain("@PostMapping").doesNotContain("@PutMapping").doesNotContain("@PatchMapping").doesNotContain("@DeleteMapping").doesNotContain("@RequestMapping");
  }

  /** The route exists only where the Account Lifecycle datasource is wired — never unconditionally. */
  @Test
  void theControllerIsConditionalOnTheAccountLifecycleDatasource() {
    ConditionalOnProperty condition = dev.kpssos.platform.app.account.MaterializationEligibilityController.class.getAnnotation(ConditionalOnProperty.class);

    assertThat(condition).as("the controller must be @ConditionalOnProperty").isNotNull();
    assertThat(condition.prefix()).isEqualTo("kpss.platform.account.datasource");
    assertThat(condition.name()).containsExactly("jdbc-url");
    assertThat(condition.havingValue()).isEmpty(); // present-and-non-empty, exactly like AccountLifecycleModule
  }

  // ---- caller-specific authorization is required, on the principal --------------------------------------------------------

  /** The policy decides on the verified principal's caller id, from a single explicit allowlist of exactly read-api. */
  @Test
  void theCallerPolicyAuthorizesTheVerifiedPrincipalAgainstAnExplicitReadApiOnlyAllowlist() throws IOException {
    String policy = stripComments(Files.readString(locate(POLICY)));

    assertThat(policy).contains("authorization.requireWorkload()").contains("caller.callerId()");
    assertThat(policy).containsPattern("READ_API_CALLER_ID\\s*=\\s*\"read-api\"");
    assertThat(policy).containsPattern("ALLOWED_CALLERS\\s*=\\s*Set\\.of\\(READ_API_CALLER_ID\\)");
    assertThat(policy).containsPattern("STAGE0_LEGACY_CALLER_ID\\s*=\\s*\"stage0-legacy\"");
    // Stage-0 is refused explicitly, before the allowlist is even consulted
    assertThat(policy.indexOf("STAGE0_LEGACY_CALLER_ID.equals(")).isGreaterThan(-1).isLessThan(policy.indexOf("ALLOWED_CALLERS.contains("));
    // no other workload is ever named, and no wildcard / "any authenticated workload" shortcut exists
    for (String other : List.of("\"core\"", "\"planner-api\"", "\"ai-api\"", "\"analytics-api\"", "\"*\"")) {
      assertThat(policy).as(other).doesNotContain(other);
    }
    assertThat(policy).doesNotContain("return true").doesNotContain("isEmpty()");
  }

  /** The policy never looks at a raw header: a Stage-0 caller can spell x-service-caller as anything. */
  @Test
  void noRawCallerHeaderDecidesAuthorization() throws IOException {
    for (String file : List.of(POLICY, CONTROLLER)) {
      String code = stripComments(Files.readString(locate(file)));
      assertThat(code).as(file).doesNotContainIgnoringCase("x-service-caller").doesNotContainIgnoringCase("x-service-auth").doesNotContain("getHeader").doesNotContain("HttpServletRequest").doesNotContain("@RequestHeader");
    }
  }

  // ---- authorization strictly precedes the owner query ----------------------------------------------------------------------

  /** In the handler, the caller check comes first, then input parsing, then — only then — the owner query. */
  @Test
  void authorizationPrecedesInputParsingAndTheOwnerQuery() throws IOException {
    String code = stripComments(Files.readString(locate(CONTROLLER)));
    int handler = code.indexOf("materializationEligibility(");
    assertThat(handler).as("the handler method").isGreaterThan(-1);
    String body = code.substring(handler, code.indexOf("private static UUID parse"));

    int authorize = body.indexOf("callers.require()");
    int parse = body.indexOf("parse(userId)");
    int query = body.indexOf("query.execute(");
    assertThat(authorize).isGreaterThan(-1);
    assertThat(parse).isGreaterThan(authorize);
    assertThat(query).isGreaterThan(parse);
    // and the query is invoked exactly once, with nothing else touching the owner before authorization
    assertThat(count(code, "query\\.execute\\(")).isEqualTo(1);
    assertThat(code.substring(0, code.indexOf("callers.require()"))).doesNotContain("query.execute(");
  }

  // ---- the response excludes the standing ------------------------------------------------------------------------------------

  /** The wire body is assembled from exactly the two contract getters — nothing of the standing is reachable. */
  @Test
  void theWireBodyIsBuiltFromExactlyTheTwoContractFields() throws IOException {
    String code = stripComments(Files.readString(locate(CONTROLLER)));
    int start = code.indexOf("static Map<String, Object> toWire(");
    assertThat(start).isGreaterThan(-1);
    String toWire = code.substring(start);

    assertThat(count(toWire, "body\\.put\\(")).isEqualTo(2);
    assertThat(toWire).contains("body.put(\"userId\", response.getUserId())").contains("body.put(\"eligible\", response.getEligible())");
    for (String forbidden : List.of("standing", "Standing", "statusVersion", "StatusVersion", "createdAt", "updatedAt", "email", "role", "reason")) {
      assertThat(code).as(forbidden).doesNotContain(forbidden);
    }
  }

  // ---- nothing else came along ------------------------------------------------------------------------------------------------

  /**
   * W4-G adds no SQL: the Flyway inventory as of W4-G — exactly V001–V012 — is unchanged, and every later migration is
   * a NEW forward version above it (V013 = the Wave 2 DEV_READY gap closure, not W4-G). The pinned content of every
   * historical file is guarded by {@code MigrationHistoryImmutabilityTest}.
   */
  @Test
  void noMigrationWasAdded() throws IOException {
    Path migrations = locate("platform-foundation/src/main/resources/db/migration");
    try (var files = Files.list(migrations)) {
      List<String> versions = files.map(f -> f.getFileName().toString()).filter(n -> n.startsWith("V")).map(n -> n.substring(0, n.indexOf("__"))).sorted().toList();
      List<String> w4gEra = versions.stream().filter(v -> Integer.parseInt(v.substring(1)) <= 12).toList();
      assertThat(w4gEra).containsExactly("V001", "V002", "V003", "V004", "V005", "V006", "V007", "V008", "V009", "V010", "V011", "V012");
      assertThat(versions.subList(w4gEra.size(), versions.size())).allSatisfy(v -> assertThat(Integer.parseInt(v.substring(1))).isGreaterThan(12));
    }
  }

  /** Exactly ONE Read API production file consumes the route: the stateless source client. Any other file naming it fails. */
  @Test
  void noReadApiClientExistsYet() throws IOException {
    Path readApiSrc = locate("platform-app").getParent().getParent().resolve("read-api/src"); // services/read-api/src
    assertThat(readApiSrc).as("services/read-api/src must exist for this check to mean anything").isDirectory();
    List<String> offenders;
    try (var files = Files.walk(readApiSrc)) {
      offenders =
          files
              .filter(f -> f.toString().endsWith(".ts") && !f.toString().contains("__tests__"))
              .filter(
                  f -> {
                    try {
                      String text = Files.readString(f);
                      return text.contains("materialization-eligibility") || text.contains("getMaterializationEligibility") || text.contains("MATERIALIZATION_NOT_ELIGIBLE");
                    } catch (IOException e) {
                      throw new IllegalStateException(e);
                    }
                  })
              .map(f -> readApiSrc.getParent().getParent().getParent().relativize(f).toString().replace('\\', '/'))
              .sorted()
              .toList();
    }
    assertThat(offenders).containsExactly("services/read-api/src/sources/account-materialization-client.ts");
  }

  // ---- helpers ---------------------------------------------------------------------------------------------------------------

  /** Source with block, Javadoc and line comments removed, so a rule cannot be satisfied (or tripped) by prose. */
  private static String stripComments(String source) {
    return source.replaceAll("(?s)/\\*.*?\\*/", "").replaceAll("(?m)//.*$", "");
  }

  private static int count(String text, String regex) {
    Matcher m = Pattern.compile(regex).matcher(text);
    int n = 0;
    while (m.find()) n++;
    return n;
  }

  private static Path locate(String relative) {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      Path candidate = dir.resolve(relative);
      if (Files.exists(candidate)) return candidate;
      Path sibling = dir.resolve("services/spring-platform").resolve(relative);
      if (Files.exists(sibling)) return sibling;
      dir = dir.getParent();
    }
    throw new IllegalStateException("cannot locate " + relative + " from " + Path.of("").toAbsolutePath());
  }
}
