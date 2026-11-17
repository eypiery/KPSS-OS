package dev.kpssos.platform.app;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import dev.kpssos.platform.app.knowledgeengine.ContentVersionDeliveryController;
import dev.kpssos.platform.app.knowledgeengine.ContentVersionDeliveryRouteConfiguration;
import dev.kpssos.platform.app.questionbank.LearnerQuestionArtifactController;
import dev.kpssos.platform.app.questionbank.LearnerQuestionArtifactRouteConfiguration;
import java.io.IOException;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * W6-S (WAVE6_EXECUTION_BRIEF §2 T3, §4 W6-S) — the module-local fence of the two Wave 6 delivery routes. Plain JUnit over
 * an ArchUnit import (so structural assertions and rules run in one surefire class):
 *
 * <ul>
 *   <li>the delivery controllers live ONLY in {@code platform.app.knowledgeengine} / {@code platform.app.questionbank}, and
 *       those two packages hold no other controller;
 *   <li>the Knowledge Engine route classes depend on the Knowledge Engine ONLY through {@code knowledgeengine.delivery},
 *       and nothing outside {@code platform.app.knowledgeengine} reaches {@code knowledgeengine.delivery};
 *   <li>both routes are OFF BY DEFAULT: controller AND configuration carry {@code @ConditionalOnBooleanProperty(name =
 *       <switch>, havingValue = true, matchIfMissing = false)};
 *   <li>each controller binds exactly ONE GET handler, on exactly the path its contract's {@code x-contract.transport}
 *       names.
 * </ul>
 */
class Wave6DeliveryRouteArchTest {

  private static final JavaClasses MAIN =
      new ClassFileImporter().withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS).importPackages("dev.kpssos.platform");

  private static final Set<String> KE_ROUTE_CLASSES =
      Set.of(
          "dev.kpssos.platform.app.knowledgeengine.ContentVersionDeliveryController",
          "dev.kpssos.platform.app.knowledgeengine.ContentDeliveryCallerPolicy",
          "dev.kpssos.platform.app.knowledgeengine.ContentVersionDeliveryRouteConfiguration");

  private static boolean isController(JavaClass c) {
    return c.isAnnotatedWith(RestController.class) || c.isAnnotatedWith(org.springframework.stereotype.Controller.class);
  }

  @Test
  void deliveryControllersLiveOnlyInTheTwoCompositionPackages() {
    Set<String> inThePackages =
        MAIN.stream()
            .filter(Wave6DeliveryRouteArchTest::isController)
            .filter(c -> c.getPackageName().equals("dev.kpssos.platform.app.knowledgeengine") || c.getPackageName().equals("dev.kpssos.platform.app.questionbank"))
            .map(JavaClass::getName)
            .collect(Collectors.toCollection(TreeSet::new));
    assertThat(inThePackages)
        .containsExactly(
            "dev.kpssos.platform.app.knowledgeengine.ContentVersionDeliveryController",
            "dev.kpssos.platform.app.questionbank.LearnerQuestionArtifactController");

    // a controller that reaches either delivery owner read lives in its composition package
    classes()
        .that(DescribedPredicate.describe("are controllers", Wave6DeliveryRouteArchTest::isController))
        .and()
        .haveSimpleNameContaining("Delivery")
        .should()
        .resideInAnyPackage("dev.kpssos.platform.app.knowledgeengine", "dev.kpssos.platform.app.questionbank")
        .allowEmptyShould(false)
        .check(MAIN);
  }

  @Test
  void theKnowledgeEngineRouteReachesTheKnowledgeEngineOnlyThroughItsDeliveryPackage() {
    noClasses()
        .that(DescribedPredicate.describe("are the W6-S route classes", (JavaClass c) -> KE_ROUTE_CLASSES.contains(c.getName())))
        .should()
        .dependOnClassesThat(
            DescribedPredicate.describe(
                "a Knowledge Engine class outside knowledgeengine.delivery",
                (JavaClass c) ->
                    c.getPackageName().startsWith("dev.kpssos.platform.knowledgeengine")
                        && !c.getPackageName().equals("dev.kpssos.platform.knowledgeengine.delivery")))
        .check(MAIN);

    assertThat(MAIN.stream().filter(c -> KE_ROUTE_CLASSES.contains(c.getName())).count()).isEqualTo(KE_ROUTE_CLASSES.size());

    noClasses()
        .that()
        .resideInAPackage("dev.kpssos.platform.app..")
        .and()
        .resideOutsideOfPackage("dev.kpssos.platform.app.knowledgeengine")
        .should()
        .dependOnClassesThat()
        .resideInAPackage("dev.kpssos.platform.knowledgeengine.delivery..")
        .because("only the W6-S composition package wires the Knowledge Engine delivery owner query")
        .check(MAIN);
  }

  @Test
  void bothRoutesAreOffByDefault_controllerAndConfigurationAlike() {
    assertSwitch(ContentVersionDeliveryController.class, ContentVersionDeliveryRouteConfiguration.ENABLED_PROPERTY);
    assertSwitch(ContentVersionDeliveryRouteConfiguration.class, ContentVersionDeliveryRouteConfiguration.ENABLED_PROPERTY);
    assertSwitch(LearnerQuestionArtifactController.class, LearnerQuestionArtifactRouteConfiguration.ENABLED_PROPERTY);
    assertSwitch(LearnerQuestionArtifactRouteConfiguration.class, LearnerQuestionArtifactRouteConfiguration.ENABLED_PROPERTY);
    assertThat(ContentVersionDeliveryRouteConfiguration.ENABLED_PROPERTY).isEqualTo("kpss.platform.knowledgeengine.delivery-route.enabled");
    assertThat(LearnerQuestionArtifactRouteConfiguration.ENABLED_PROPERTY).isEqualTo("kpss.platform.questionbank.learner-artifact-route.enabled");
  }

  @Test
  void eachControllerBindsOneGetHandlerOnTheContractTransportPath() throws IOException {
    assertOneGet(
        ContentVersionDeliveryController.class,
        transportPath("contracts/schema/queries/knowledge-engine.get-content-version-delivery.v1.json"),
        "/v1/internal/knowledge-engine/content-versions/{contentVersionId}/delivery");
    assertOneGet(
        LearnerQuestionArtifactController.class,
        transportPath("contracts/schema/queries/question-bank.get-learner-question-artifact.v1.json"),
        "/v1/internal/question-bank/question-versions/{questionVersionId}/learner-artifact");
  }

  private static void assertSwitch(Class<?> type, String property) {
    ConditionalOnBooleanProperty flag = type.getAnnotation(ConditionalOnBooleanProperty.class);
    assertThat(flag).as("%s carries the route switch", type.getSimpleName()).isNotNull();
    assertThat(flag.name()).containsExactly(property);
    assertThat(flag.value()).isEmpty();
    assertThat(flag.prefix()).isEmpty();
    assertThat(flag.havingValue()).isTrue();
    assertThat(flag.matchIfMissing()).as("%s: missing switch = route absent", type.getSimpleName()).isFalse();
  }

  private static void assertOneGet(Class<?> controller, String contractPath, String expectedPath) {
    assertThat(contractPath).isEqualTo(expectedPath);
    assertThat(controller.getAnnotation(RequestMapping.class)).as("no class-level mapping").isNull();
    List<Method> handlers =
        Arrays.stream(controller.getDeclaredMethods())
            .filter(
                m ->
                    m.isAnnotationPresent(GetMapping.class)
                        || m.isAnnotationPresent(PostMapping.class)
                        || m.isAnnotationPresent(PutMapping.class)
                        || m.isAnnotationPresent(PatchMapping.class)
                        || m.isAnnotationPresent(DeleteMapping.class)
                        || m.isAnnotationPresent(RequestMapping.class))
            .toList();
    assertThat(handlers).hasSize(1);
    GetMapping get = handlers.get(0).getAnnotation(GetMapping.class);
    assertThat(get).as("the one handler is a GET").isNotNull();
    Set<String> paths = new TreeSet<>(Arrays.asList(get.value()));
    paths.addAll(Arrays.asList(get.path()));
    assertThat(paths).containsExactly(expectedPath);
  }

  /** The route path of a query contract's {@code x-contract.transport} ({@code "GET <path> (…"}). */
  private static String transportPath(String schema) throws IOException {
    String transport = new ObjectMapper().readTree(Files.readString(repoRoot().resolve(schema))).get("x-contract").get("transport").asText();
    assertThat(transport).startsWith("GET /v1/internal/");
    String path = transport.substring("GET ".length(), transport.indexOf(' ', "GET ".length()));
    return path;
  }

  private static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null && !Files.isDirectory(dir.resolve("contracts/schema/queries"))) {
      dir = dir.getParent();
    }
    assertThat(dir).as("located the repo root").isNotNull();
    return dir;
  }
}
