package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.app.learning.AccountEligibilityAdapter;
import dev.kpssos.platform.app.learning.CurriculumConceptResolutionAdapter;
import dev.kpssos.platform.app.learning.HttpProgressBaselineClient;
import dev.kpssos.platform.app.learning.LearningBackfillRunner;
import dev.kpssos.platform.app.learning.LearningCompositionConfiguration;
import dev.kpssos.platform.app.learning.MigratedPreparationAdapter;
import dev.kpssos.platform.app.learning.SyntheticMappingFixtureLoader;
import dev.kpssos.platform.app.learning.W7hPlatformStack;
import dev.kpssos.platform.curriculum.CurriculumIdentity;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.learning.LearningModule;
import dev.kpssos.platform.learning.backfill.BackfillSummary;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.LearnerEligibility;
import dev.kpssos.platform.learning.port.PreparationScope;
import dev.kpssos.platform.learning.port.ResolutionOutcome;
import dev.kpssos.platform.learning.store.BackfillCheckpointStore.RejectionReason;
import dev.kpssos.platform.preparation.BaselineTarget;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;

/**
 * W7-H exit evidence (WAVE7_EXECUTION_BRIEF §4 W7-H "Wave7CompositionAppIT"): the full application with the Learning,
 * Preparation, Curriculum Registry, Account Lifecycle and Knowledge Engine contexts wired and the operator backfill on,
 * against real PostgreSQL 17 and a stub progress-api serving W7-C's baseline golden.
 *
 * <ul>
 *   <li>the backfill runs END-TO-END at startup through the real ports: two eligible, attributed learners imported, the
 *       learner without an Account Lifecycle standing parked as {@code ELIGIBILITY_NOT_ESTABLISHED}; attributed pins =
 *       {@code BaselineTarget.KPSS_V1}; concept rows only under READY (W7-D2 fixture (a), test profile);
 *   <li>the adapter's {@code conceptFanIn} equals fixture (a)'s inverse fan-in with derived topic ids (every concept, each
 *       list sorted, N:1 lists complete), and is {@code Unavailable} for fixture (b) stored as a real draft artifact of the
 *       SEALED v1 (a mapping id that exists but is not the effective one), an unknown id and a version without a seal;
 *   <li>unsealed V012 -> {@code MAPPING_NOT_SEALED}, zero concept rows; synthetic label outside the test profile ->
 *       refused (NOT_READY);
 *   <li>a context with a non-KPSS_V1 {@code BaselineTarget} bean refuses to start; an under- or over-privileged backfill
 *       role aborts startup before anything is read;
 *   <li>W7-C's golden is served UNCHANGED end to end, incl. its multi-dimensional {@code tags} value {@code
 *       [["a","b"],["c",null]]}: the widened port carries it losslessly (WAVE7 §7 D-SW4-TAGS), the mirror stores it as a
 *       2x2 TEXT[] with {@code tags_count = cardinality = 4} and the {@code TagsDigest} = sha256 of its JCS bytes.
 * </ul>
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class Wave7CompositionAppIT {

  private static final UUID V1 = CurriculumIdentity.versionId("1.0");
  /** W7-C golden validResponses[0].learners[0].wrongAnswers[1]: tags = [["a","b"],["c",null]]. */
  private static final UUID NESTED_TAGS_WRONG_ANSWER = UUID.fromString("00000000-0000-4000-8000-0000007c4002");

  private static W7hPlatformStack stack;
  private static String sealedDb;
  private static String unsealedDb;
  private static String baselineUrl;
  private static UUID mappingId;
  private static UUID notReadyDraftId;
  private static SyntheticMappingFixtureLoader.Fixture ready;

  @BeforeAll
  static void provision() {
    stack = new W7hPlatformStack();
    ready = SyntheticMappingFixtureLoader.load(SyntheticMappingFixtureLoader.Variant.READY);
    sealedDb = stack.migratedDatabase("w7h_sealed");
    stack.seedLearners(sealedDb);
    // fixture (b) as a real, never-sealed draft artifact of v1, submitted before fixture (a) seals v1
    notReadyDraftId = stack.draftFixture(sealedDb, SyntheticMappingFixtureLoader.load(SyntheticMappingFixtureLoader.Variant.NOT_READY));
    mappingId = stack.sealFixture(sealedDb, ready);
    unsealedDb = stack.migratedDatabase("w7h_unsealed");
    stack.seedLearners(unsealedDb);
    stack.publishV1(unsealedDb);
    baselineUrl = stack.startBaselineStub();
  }

  @AfterAll
  static void stop() {
    if (stack != null) stack.close();
  }

  private static Throwable root(Throwable e) {
    Throwable t = e;
    while (t.getCause() != null && t.getCause() != t) t = t.getCause();
    return t;
  }

  private static long count(String db, String sql, Object... params) {
    return stack.count(db, sql, params);
  }

  @Test
  @Order(1)
  void the_backfill_runs_end_to_end_with_kpss_v1_attribution_and_concept_rows_under_ready() {
    try (ConfigurableApplicationContext context =
        W7hPlatformStack.start(stack.composition(sealedDb, "test", baselineUrl, "w7h-run-ready", W7hPlatformStack.LEARNING_BACKFILL_ROLE))) {
      assertThat(context.getBeanNamesForType(LearningCompositionConfiguration.class)).hasSize(1);
      assertThat(context.getBeanNamesForType(HttpProgressBaselineClient.class)).hasSize(1);
      ContextBoundDataSource backfillPool = context.getBean("learningBackfillDataSource", ContextBoundDataSource.class);
      assertThat(backfillPool.contextName()).isEqualTo(LearningModule.BACKFILL_CONTEXT_NAME);
      assertThat(backfillPool.jdbc().sql("SELECT current_user").query(String.class).single()).isEqualTo(W7hPlatformStack.LEARNING_BACKFILL_ROLE);

      BackfillSummary summary = context.getBean(LearningBackfillRunner.class).lastSummary();
      assertThat(summary).as("the runner ran at startup").isNotNull();
      assertThat(summary.imported()).isEqualTo(2);
      assertThat(summary.rejected(RejectionReason.ELIGIBILITY_NOT_ESTABLISHED)).isEqualTo(1);
      assertThat(summary.rejectedTotal()).isEqualTo(1);
      assertThat(stack.stubRequests.get()).as("two baseline pages").isGreaterThanOrEqualTo(2);

      assertThat(count(sealedDb, "SELECT count(*) FROM learning.learning_backfill_checkpoint WHERE run_key = 'w7h-run-ready' AND status = 'completed'")).isEqualTo(2);
      assertThat(count(sealedDb, "SELECT count(*) FROM learning.learning_backfill_checkpoint WHERE run_key = 'w7h-run-ready' AND status = 'rejected' AND rejection_reason = 'ELIGIBILITY_NOT_ESTABLISHED' AND user_id = ?::uuid", W7hPlatformStack.U3.toString()))
          .isEqualTo(1);

      // attribution: every attributed row carries the KPSS v1 baseline Preparation of its learner (T8)
      UUID prep1 = BaselineTarget.KPSS_V1.baselinePreparationId(W7hPlatformStack.U1);
      assertThat(count(sealedDb, "SELECT count(*) FROM learning.preparation_progress WHERE user_id = ?::uuid", W7hPlatformStack.U1.toString())).isEqualTo(2);
      assertThat(count(sealedDb, "SELECT count(*) FROM learning.preparation_progress WHERE preparation_id <> ?::uuid AND user_id = ?::uuid", prep1.toString(), W7hPlatformStack.U1.toString())).isZero();
      assertThat(count(sealedDb, "SELECT count(*) FROM learning.learning_evidence WHERE user_id = ?::uuid", W7hPlatformStack.U1.toString())).isPositive();
      assertThat(count(sealedDb, "SELECT count(*) FROM learning.learning_evidence WHERE user_id = ?::uuid AND preparation_id IS DISTINCT FROM ?::uuid", W7hPlatformStack.U1.toString(), prep1.toString())).isZero();
      assertThat(count(sealedDb, "SELECT count(*) FROM learning.learning_evidence WHERE user_id = ?::uuid", W7hPlatformStack.U3.toString())).as("parked learner imports nothing").isZero();
      MigratedPreparationAdapter preparations = context.getBean(MigratedPreparationAdapter.class);
      assertThat(preparations.scopeOf(W7hPlatformStack.U1))
          .isEqualTo(new PreparationScope.Attributed(prep1, BaselineTarget.KPSS_V1.curriculumVersionId(), BaselineTarget.KPSS_V1.examVersionId()));
      assertThat(preparations.scopeOf(W7hPlatformStack.U3)).isEqualTo(new PreparationScope.NoBaseline());
      assertThat(context.getBean(AccountEligibilityAdapter.class).eligibilityOf(W7hPlatformStack.U3)).isEqualTo(LearnerEligibility.NOT_ESTABLISHED);

      // W7-C's golden imported UNCHANGED: the multi-dimensional tags value is mirrored losslessly (D-SW4-TAGS)
      assertThat(count(sealedDb, "SELECT count(*) FROM learning.legacy_wrong_answer WHERE id = ?::uuid AND user_id = ?::uuid"
              + " AND array_dims(tags) = '[1:2][1:2]' AND tags IS NOT DISTINCT FROM ARRAY[['a','b'],['c',NULL]]::text[]"
              + " AND tags_count = 4 AND cardinality(tags) = 4"
              + " AND tags_sha256 = '42e9b6566486613b53f9dba551eaa9aa343d17c397ef8de53ad8205275b9fea5'",
          NESTED_TAGS_WRONG_ANSWER.toString(), W7hPlatformStack.U1.toString()))
          .as("[[\"a\",\"b\"],[\"c\",null]] -> a 2x2 TEXT[], count 4, sha256(JSON.stringify)").isEqualTo(1);
      assertThat(count(sealedDb, "SELECT count(*) FROM learning.legacy_wrong_answer WHERE user_id = ?::uuid"
              + " AND tags IS NOT DISTINCT FROM ARRAY['paragraf', NULL, 'NULL']::text[] AND tags_count = 3", W7hPlatformStack.U1.toString()))
          .as("the flat value with a SQL NULL and the text NULL").isEqualTo(1);
      assertThat(count(sealedDb, "SELECT count(*) FROM learning.legacy_wrong_answer WHERE tags::text LIKE '%flattened%'")).isZero();

      // concept rows only under READY, keyed on the sealed fixture mapping
      assertThat(count(sealedDb, "SELECT count(*) FROM learning.global_learner_knowledge WHERE user_id = ?::uuid", W7hPlatformStack.U1.toString())).isPositive();
      assertThat(count(sealedDb, "SELECT count(*) FROM learning.global_learner_knowledge WHERE mapping_id <> ?::uuid", mappingId.toString())).isZero();

      CurriculumConceptResolutionAdapter adapter = context.getBean(CurriculumConceptResolutionAdapter.class);
      ConceptFanInResult fanIn = adapter.conceptFanIn(mappingId);
      assertThat(fanIn).isInstanceOf(ConceptFanInResult.Available.class);
      assertThat(((ConceptFanInResult.Available) fanIn).fanIn().fanIn()).isEqualTo(ready.inverseFanIn());
      assertThat(((ConceptFanInResult.Available) fanIn).fanIn().curriculumVersionId()).isEqualTo(V1);
      assertThat(ready.inverseFanIn().values()).anySatisfy(ids -> assertThat(ids).hasSizeGreaterThan(1));
      // fixture (b): a stored artifact of the SEALED v1 that is not its effective mapping
      assertThat(notReadyDraftId).isNotEqualTo(mappingId);
      assertThat(count(sealedDb, "SELECT count(*) FROM curriculum_registry.topic_concept_mapping WHERE id = ?::uuid AND curriculum_version_id = ?::uuid", notReadyDraftId.toString(), V1.toString()))
          .as("the draft really exists on v1").isEqualTo(1);
      assertThat(count(sealedDb, "SELECT count(*) FROM curriculum_registry.topic_concept_mapping_seal WHERE curriculum_version_id = ?::uuid AND mapping_id = ?::uuid", V1.toString(), mappingId.toString()))
          .as("v1 is sealed on fixture (a)").isEqualTo(1);
      assertThat(adapter.conceptFanIn(notReadyDraftId)).isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING));
      assertThat(adapter.conceptFanIn(UUID.fromString("00000000-0000-4000-8000-0000007cffff"))).isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING));
    }
  }

  @Test
  @Order(2)
  void a_synthetic_seal_label_outside_the_test_profile_is_refused() {
    try (ConfigurableApplicationContext context =
        W7hPlatformStack.start(stack.composition(sealedDb, "local", baselineUrl, "w7h-run-local", W7hPlatformStack.LEARNING_BACKFILL_ROLE))) {
      CurriculumConceptResolutionAdapter adapter = context.getBean(CurriculumConceptResolutionAdapter.class);
      assertThat(adapter.resolve(V1, "paragraf").outcome()).isEqualTo(ResolutionOutcome.NOT_READY);
      assertThat(adapter.conceptFanIn(mappingId)).isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NOT_READY));
      BackfillSummary summary = context.getBean(LearningBackfillRunner.class).lastSummary();
      assertThat(summary.imported()).isEqualTo(2);
      assertThat(summary.mappingNotSealed()).as("the concept stage refused (MAPPING_NOT_SEALED)").isPositive();
    }
  }

  @Test
  @Order(3)
  void an_unsealed_curriculum_version_gives_mapping_not_sealed_and_zero_concept_rows() {
    try (ConfigurableApplicationContext context =
        W7hPlatformStack.start(stack.composition(unsealedDb, "test", baselineUrl, "w7h-run-unsealed", W7hPlatformStack.LEARNING_BACKFILL_ROLE))) {
      BackfillSummary summary = context.getBean(LearningBackfillRunner.class).lastSummary();
      assertThat(summary.imported()).isEqualTo(2);
      assertThat(summary.mappingNotSealed()).isPositive();
      assertThat(count(unsealedDb, "SELECT count(*) FROM learning.global_learner_knowledge")).isZero();
      assertThat(count(unsealedDb, "SELECT count(*) FROM learning.glk_contributor")).isZero();
      assertThat(count(unsealedDb, "SELECT count(*) FROM learning.global_sr_state")).isZero();
      assertThat(count(unsealedDb, "SELECT count(*) FROM learning.preparation_concept_progress")).isZero();
      assertThat(count(unsealedDb, "SELECT count(*) FROM learning.preparation_progress WHERE user_id = ?::uuid", W7hPlatformStack.U1.toString())).as("topic level needs no mapping").isEqualTo(2);
      CurriculumConceptResolutionAdapter adapter = context.getBean(CurriculumConceptResolutionAdapter.class);
      assertThat(adapter.resolve(V1, "paragraf").outcome()).isEqualTo(ResolutionOutcome.NO_EFFECTIVE_MAPPING);
      assertThat(adapter.conceptFanIn(mappingId)).isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING));
    }
  }

  /**
   * A BaselineTarget other than KPSS_V1 (replaces the Preparation default, which is {@code @ConditionalOnMissingBean}).
   * Deliberately NOT annotated: it sits under the component-scan root and must reach only the one start it is passed to.
   */
  static class OtherBaselineTarget {
    @Bean
    BaselineTarget preparationBaselineTarget() {
      return new BaselineTarget("kpss", "v2", UUID.fromString("00000000-0000-4000-8000-0000007ca001"), UUID.fromString("00000000-0000-4000-8000-0000007ca002"), "w7h-other-baseline");
    }
  }

  @Test
  @Order(4)
  void a_context_with_a_non_kpss_v1_baseline_target_refuses_to_start() {
    Map<String, String> props = stack.composition(unsealedDb, "test", baselineUrl, null, null);
    props.put("spring.main.allow-bean-definition-overriding", "true"); // only so the test bean can replace the Preparation default
    assertThatThrownBy(() -> W7hPlatformStack.start(props, OtherBaselineTarget.class).close())
        .satisfies(e -> assertThat(root(e)).isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("KPSS v1"));
  }

  @Test
  @Order(5)
  void an_under_or_over_privileged_backfill_role_aborts_startup_before_anything_is_read() {
    int before = stack.stubRequests.get();
    Map<String, String> under = stack.composition(unsealedDb, "test", baselineUrl, "w7h-run-under", W7hPlatformStack.KE_ROLE);
    assertThatThrownBy(() -> W7hPlatformStack.start(under).close())
        .satisfies(e -> assertThat(root(e)).isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("backfill role"));

    Map<String, String> over = stack.composition(unsealedDb, "test", baselineUrl, "w7h-run-over", W7hPlatformStack.LEARNING_BACKFILL_ROLE);
    over.put("kpss.platform.learning.backfill.datasource.username", over.get("spring.datasource.username"));
    over.put("kpss.platform.learning.backfill.datasource.password", over.get("spring.datasource.password"));
    assertThatThrownBy(() -> W7hPlatformStack.start(over).close())
        .satisfies(e -> assertThat(root(e)).isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("backfill role"));

    assertThat(stack.stubRequests.get()).as("no baseline page read by a refused run").isEqualTo(before);
    assertThat(count(unsealedDb, "SELECT count(*) FROM learning.learning_backfill_run WHERE run_key IN ('w7h-run-under', 'w7h-run-over')")).isZero();
  }
}
