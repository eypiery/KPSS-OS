package dev.kpssos.platform.app.planner;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.curriculum.learningmap.LearningMapAssembly;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.planner.backfill.PlannerBackfill;
import dev.kpssos.platform.planner.persistence.PlannerStores;
import dev.kpssos.platform.planner.port.PlannerBaselinePort;
import dev.kpssos.platform.planner.port.PlannerEligibilityPort;
import dev.kpssos.platform.planner.port.PlannerPreparationPort;
import dev.kpssos.platform.planner.port.PlannerTopicResolutionPort;
import dev.kpssos.platform.preparation.BaselineTarget;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery;
import java.net.URI;
import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import java.util.Objects;
import javax.sql.DataSource;

/**
 * The Spring-free assembly factories of the Planner composition (WAVE8_EXECUTION_BRIEF §2 T12, §3.4 R2 seam: "H lands
 * {@code PlannerCompositionConfiguration} and the assembly factories first, because K's CLI is built through them").
 * {@link PlannerCompositionConfiguration} builds every cross-context port and the backfill through these methods, and
 * W8-K's local-only parity CLI calls the same methods by constructor-style composition, so the two graphs cannot drift.
 *
 * <p>Every factory takes only seams the composition may use (T8 / T9 / T3): {@code MigratedBaselinePreparationQuery} +
 * {@code BaselineTarget}, {@code LearningMapAssembly.legacyTopicReferenceResolver} over the curriculum's own pool, and
 * {@code MaterializationEligibilityQuery}. None of them opens a pool: the caller owns every DataSource.
 */
public final class PlannerCompositionAssembly {

  /** The connect timeout of the baseline client's HTTP client. */
  public static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);

  private PlannerCompositionAssembly() {}

  /**
   * The T8 attribution port. Refuses any {@link BaselineTarget} other than {@link BaselineTarget#KPSS_V1} (the only
   * accepted migrated baseline; W7-H precedent): attributing to another target would pin learners to an unaccepted
   * curriculum / exam version.
   *
   * @throws PlatformConfigurationException when {@code target} is not {@code BaselineTarget.KPSS_V1}
   */
  public static MigratedPreparationPlannerAdapter preparation(MigratedBaselinePreparationQuery query, BaselineTarget target) {
    Objects.requireNonNull(query, "query");
    if (!BaselineTarget.KPSS_V1.equals(target)) {
      throw new PlatformConfigurationException(
          "the Planner composition attributes learners only to the KPSS v1 baseline: the BaselineTarget bean must equal BaselineTarget.KPSS_V1");
    }
    return new MigratedPreparationPlannerAdapter(query, target);
  }

  /** The T3 eligibility port over the Account Lifecycle query. */
  public static AccountEligibilityPlannerAdapter eligibility(MaterializationEligibilityQuery query) {
    return new AccountEligibilityPlannerAdapter(query);
  }

  /** The T9 topic-resolution port over W7-H's committed resolver, read-only over the curriculum's own pool. */
  public static CurriculumTopicResolutionAdapter topicResolution(DataSource curriculum, ObjectMapper objectMapper) {
    Objects.requireNonNull(curriculum, "curriculum");
    Objects.requireNonNull(objectMapper, "objectMapper");
    return new CurriculumTopicResolutionAdapter(LearningMapAssembly.legacyTopicReferenceResolver(curriculum, objectMapper));
  }

  /**
   * The {@code planner.get-planner-baseline} v1 client with a bounded connect timeout and NO redirect following.
   *
   * @throws IllegalArgumentException on an invalid URL / caller / page size, or an empty credential
   */
  public static HttpPlannerBaselineClient baselineClient(URI baseUrl, String callerId, String credential, int pageSize, ObjectMapper objectMapper) {
    HttpClient http = HttpClient.newBuilder().connectTimeout(CONNECT_TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build();
    return new HttpPlannerBaselineClient(baseUrl, callerId, credential, pageSize, http, objectMapper);
  }

  /** Every Planner JDBC store over one pool (the backfill pool for the backfill; the runtime pool for parity). */
  public static PlannerStores stores(DataSource pool) {
    return PlannerStores.over(Objects.requireNonNull(pool, "pool"));
  }

  /** W8-E's backfill over the stores of the BACKFILL pool ({@code kpss_planner_backfill}). */
  public static PlannerBackfill backfill(
      PlannerBaselinePort baseline,
      PlannerEligibilityPort eligibility,
      PlannerPreparationPort preparations,
      PlannerTopicResolutionPort topics,
      DataSource backfillPool,
      Clock clock,
      int pageSize) {
    return PlannerBackfill.over(baseline, eligibility, preparations, topics, stores(backfillPool), clock, pageSize);
  }
}
