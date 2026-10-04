package dev.kpssos.platform.account;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaMethodCall;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * W4-G — structural guarantees of the materialization-eligibility owner seam. Complements
 * {@link AccountLifecycleArchTest} (which stays as accepted): the new query is READ-ONLY over the standing repository port,
 * has no persistence technology of its own, does not reach into the staged / shadow / initialization machinery, and carries
 * no Spring stereotype (it is composed explicitly in {@code AccountLifecycleModule}).
 */
@AnalyzeClasses(
    packages = "dev.kpssos.platform.account",
    importOptions = com.tngtech.archunit.core.importer.ImportOption.DoNotIncludeTests.class)
class MaterializationEligibilityArchTest {

  /** The only repository call the query may make is the single-row {@code findByUserId} read. */
  @ArchTest
  static final ArchRule the_query_only_ever_calls_find_by_user_id_on_the_standing_repository =
      noClasses()
          .that()
          .haveSimpleName("MaterializationEligibilityQuery")
          .should()
          .callMethodWhere(
              new DescribedPredicate<JavaMethodCall>("a call to an AccountStandingRepository method other than findByUserId") {
                @Override
                public boolean test(JavaMethodCall call) {
                  return call.getTargetOwner().isAssignableTo(AccountStandingRepository.class) && !call.getName().equals("findByUserId");
                }
              })
          .because("the eligibility answer is a read: it may never bootstrap, transition or enumerate standings");

  /** No persistence technology inside the query or the policy — only the repository port. */
  @ArchTest
  static final ArchRule the_query_and_policy_have_no_persistence_technology_of_their_own =
      noClasses()
          .that()
          .haveSimpleName("MaterializationEligibilityQuery")
          .or()
          .haveSimpleName("MaterializationEligibilityPolicy")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("java.sql..", "javax.sql..", "org.springframework.jdbc..", "com.zaxxer..", "org.postgresql..")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("PostgresAccountStandingRepository")
          .because("the owner policy is pure and the query goes through the AccountStandingRepository port only");

  /** The seam does not lean on the staged command, shadow-consumer or initialization machinery. */
  @ArchTest
  static final ArchRule the_query_and_policy_do_not_reach_into_stage_machinery =
      noClasses()
          .that()
          .haveSimpleName("MaterializationEligibilityQuery")
          .or()
          .haveSimpleName("MaterializationEligibilityPolicy")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("dev.kpssos.platform.account.stage6..", "dev.kpssos.platform.account.shadow..", "dev.kpssos.platform.account.init..")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleNameStartingWith("StaffAllowlist")
          .because("eligibility is the persisted standing classified by one policy — never a staged routing / cohort / shadow fact");

  /** The pure policy knows nothing about the repository, the query or any caller. */
  @ArchTest
  static final ArchRule the_policy_is_pure =
      noClasses()
          .that()
          .haveSimpleName("MaterializationEligibilityPolicy")
          .should()
          .dependOnClassesThat()
          .haveSimpleName("AccountStandingRepository")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("MaterializationEligibilityQuery")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("AccountStanding")
          .because("the classification is a function of the standing VALUE alone");

  /** Composed explicitly by the module; never component-scanned or auto-wired. */
  @ArchTest
  static final ArchRule the_query_and_policy_carry_no_spring_stereotype =
      noClasses()
          .that()
          .haveSimpleName("MaterializationEligibilityQuery")
          .or()
          .haveSimpleName("MaterializationEligibilityPolicy")
          .should()
          .beAnnotatedWith(org.springframework.stereotype.Component.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Service.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Repository.class)
          .orShould()
          .beAnnotatedWith(org.springframework.context.annotation.Configuration.class)
          .orShould()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .because("beans are defined explicitly in AccountLifecycleModule; the domain query has no transport");
}
