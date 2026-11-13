package dev.kpssos.platform.knowledgeengine.domain;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Wave 5 W5-B — the Knowledge Engine domain package is pure: no JDBC, no Spring, no Jackson and no
 * {@code java.io} (no file, stream or serialization IO). It holds the Core-parity determinants
 * only; persistence and wiring live in the module root and later slices.
 */
@AnalyzeClasses(packages = "dev.kpssos.platform.knowledgeengine.domain", importOptions = ImportOption.DoNotIncludeTests.class)
class KeDomainArchTest {

  @ArchTest
  static final ArchRule domain_is_pure =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.knowledgeengine.domain..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              "java.sql..",
              "javax.sql..",
              "org.springframework..",
              "com.fasterxml.jackson..",
              "tools.jackson..",
              "java.io..",
              "java.nio.file..",
              "java.net..")
          .because("the KE domain is IO-free Core parity code (W5-B): no JDBC, Spring, Jackson or java.io");

  @ArchTest
  static final ArchRule domain_does_not_reach_the_module_root =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.knowledgeengine.domain..")
          .should()
          .dependOnClassesThat()
          .resideOutsideOfPackages("dev.kpssos.platform.knowledgeengine.domain..", "java..")
          .because("the domain depends on the JDK alone — never on the module's persistence seam, the foundation or a framework");
}
