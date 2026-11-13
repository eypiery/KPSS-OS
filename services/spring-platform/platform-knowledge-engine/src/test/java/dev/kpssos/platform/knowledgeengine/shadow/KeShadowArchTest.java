package dev.kpssos.platform.knowledgeengine.shadow;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Boundary rules of the W5-H shadow consumer (the Account {@code AccountRegistrationShadowArchTest} precedent): it is NOT
 * wired (no Spring stereotype, nothing in the module composition references it), it never reaches the import-only
 * backfill machinery or the query side, and it has no outbound client or controller.
 */
@AnalyzeClasses(packages = "dev.kpssos.platform.knowledgeengine", importOptions = ImportOption.DoNotIncludeTests.class)
class KeShadowArchTest {

  private static final String SHADOW = "dev.kpssos.platform.knowledgeengine.shadow..";

  @ArchTest
  static final ArchRule the_shadow_consumer_is_not_wired =
      noClasses()
          .that()
          .resideInAPackage(SHADOW)
          .should()
          .beAnnotatedWith(org.springframework.stereotype.Component.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Service.class)
          .orShould()
          .beAnnotatedWith(org.springframework.context.annotation.Configuration.class)
          .orShould()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .because("W5-H ships the consumer unwired: an operator entry point or a test assembles it (brief §4 W5-H)");

  @ArchTest
  static final ArchRule the_module_composition_does_not_reference_the_shadow_consumer =
      noClasses()
          .that()
          .resideOutsideOfPackage(SHADOW)
          .and()
          .resideOutsideOfPackage("dev.kpssos.platform.knowledgeengine.query..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage(SHADOW)
          .because("only the concept-usability readiness read (W3-8) names the shadow cursor; nothing wires the consumer");

  @ArchTest
  static final ArchRule the_shadow_never_uses_the_import_only_backfill_writers =
      noClasses()
          .that()
          .resideInAPackage(SHADOW)
          .should()
          .dependOnClassesThat()
          .haveSimpleNameStartingWith("AuthoringBackfill")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("BaselinePublicationService")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("BackfillCheckpointStore")
          .orShould()
          .dependOnClassesThat()
          .resideInAPackage("dev.kpssos.platform.knowledgeengine.query..")
          .because("the consumer runs as the runtime role; the backfill role and its writers are never the event consumer");

  @ArchTest
  static final ArchRule the_shadow_has_no_outbound_client =
      noClasses()
          .that()
          .resideInAPackage(SHADOW)
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("java.net.http..", "org.springframework.web.client..", "org.springframework.web.reactive.function.client..")
          .because("facts arrive through the platform backbone table only");
}
