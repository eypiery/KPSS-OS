package dev.kpssos.platform;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * W4-G — the materialization-eligibility transport lives in the APPLICATION module and nowhere else, and it is the ONLY
 * Account Lifecycle transport. These rules complement {@code AccountLifecycleArchTest} /
 * {@code SpringFoundationBoundaryTest} (which stay byte-for-byte as accepted: the Account Lifecycle domain module has NO
 * controller) and protect the standing assumption that no HTTP path can create, change, delete or enumerate an account
 * standing.
 *
 * <p>The structural (non-ArchUnit-engine) half is {@link AccountMaterializationTransportStructureTest}.
 */
@AnalyzeClasses(packages = "dev.kpssos.platform", importOptions = ImportOption.DoNotIncludeTests.class)
class AccountMaterializationTransportFenceTest {

  /** The Account Lifecycle context stays transport-free: no controller of any kind inside it. */
  @ArchTest
  static final ArchRule the_account_lifecycle_domain_module_is_still_transport_free =
      noClasses()
          .that()
          .resideInAPackage("..platform.account..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .orShould()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RequestMapping.class)
          .because("W4-G binds ONE read route, in platform-app — the domain module never gains a controller");

  /**
   * The application module reaches the Account Lifecycle module through exactly two types: its composition root
   * ({@code AccountLifecycleModule}, imported by {@code PlatformApplication}) and the read-only owner query. No repository,
   * standing record, command service, initialization runner or staff capability is reachable from HTTP.
   */
  @ArchTest
  static final ArchRule the_application_module_reaches_account_lifecycle_only_through_its_module_and_the_owner_query =
      classes()
          .that()
          .resideInAPackage("..platform.app..")
          .should()
          .onlyDependOnClassesThat(
              DescribedPredicate.describe(
                  "not an Account Lifecycle type other than AccountLifecycleModule / MaterializationEligibilityQuery",
                  (JavaClass c) ->
                      !c.getPackageName().startsWith("dev.kpssos.platform.account")
                          || c.getSimpleName().equals("AccountLifecycleModule")
                          || c.getSimpleName().equals("MaterializationEligibilityQuery")))
          .because("no standing create / transition / delete / enumerate machinery may be reachable from the transport");

  /** The eligibility adapter authorizes from the verified principal only — it may not read the raw request. */
  @ArchTest
  static final ArchRule the_eligibility_adapter_never_reads_the_raw_request_or_its_headers =
      noClasses()
          .that()
          .resideInAPackage("..platform.app.account..")
          .should()
          .dependOnClassesThat()
          .haveFullyQualifiedName("jakarta.servlet.http.HttpServletRequest")
          .orShould()
          .dependOnClassesThat()
          .haveFullyQualifiedName("org.springframework.web.bind.annotation.RequestHeader")
          .orShould()
          .dependOnClassesThat()
          .haveFullyQualifiedName("org.springframework.web.bind.annotation.CookieValue")
          .orShould()
          .dependOnClassesThat()
          .haveFullyQualifiedName("org.springframework.web.bind.annotation.RequestBody")
          .orShould()
          .dependOnClassesThat()
          .haveFullyQualifiedName("org.springframework.web.context.request.RequestContextHolder")
          .because("caller authorization is decided on the AUTHENTICATED principal, never on a header a caller can spell (§SEC12)");

  /** The eligibility adapter exposes no mutating mapping at all. */
  @ArchTest
  static final ArchRule the_eligibility_adapter_has_no_mutating_mapping =
      noClasses()
          .that()
          .resideInAPackage("..platform.app.account..")
          .should()
          .dependOnClassesThat()
          .haveFullyQualifiedName("org.springframework.web.bind.annotation.PostMapping")
          .orShould()
          .dependOnClassesThat()
          .haveFullyQualifiedName("org.springframework.web.bind.annotation.PutMapping")
          .orShould()
          .dependOnClassesThat()
          .haveFullyQualifiedName("org.springframework.web.bind.annotation.PatchMapping")
          .orShould()
          .dependOnClassesThat()
          .haveFullyQualifiedName("org.springframework.web.bind.annotation.DeleteMapping")
          .orShould()
          .dependOnClassesThat()
          .haveFullyQualifiedName("org.springframework.web.bind.annotation.RequestMapping")
          .because("the contract binds one GET; there is no write verb on the Account Lifecycle transport");

  /** The eligibility adapter does not hold a standing store of its own: no JDBC, no persistence. */
  @ArchTest
  static final ArchRule the_eligibility_adapter_has_no_persistence_of_its_own =
      noClasses()
          .that()
          .resideInAPackage("..platform.app.account..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("java.sql..", "javax.sql..", "org.springframework.jdbc..", "org.springframework.data..", "jakarta.persistence..")
          .because("the transport asks the owner query; it never reads the Account Lifecycle tables itself");
}
