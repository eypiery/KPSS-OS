package dev.kpssos.platform.assessment;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Assessment context configuration ({@code kpss.platform.assessment.*}, WAVE9_EXECUTION_BRIEF §2 T4). Every key is
 * declared once by W9-A and final for Wave 9: later slices add none.
 *
 * <ul>
 *   <li>{@code datasource.*} — the runtime datastore ({@code kpss_assessment_app}). The context's beans are wired only
 *       when {@code datasource.jdbc-url} is present; absent = the context is not active, contributes no readiness check
 *       and opens no connection. Off by default.
 *   <li>{@code grading-datasource.*} — the submit-time key reader ({@code kpss_assessment_grader}, SELECT on {@code
 *       grading_key} only). Absent = no grader pool.
 *   <li>{@code backfill-datasource.*} — the historical set-replace pool ({@code kpss_assessment_backfill}). Absent = no
 *       backfill pool.
 *   <li>{@code pinning.*} — the T5 consumer: {@code enabled} (default false) and its dedicated READ-ONLY backbone pool
 *       {@code backbone-reader-datasource.{jdbc-url,username,password}} (a role with SELECT on {@code
 *       platform_event_backbone} only, provisioned by the operator). {@code enabled=true} without that jdbc-url refuses
 *       to start (enforced where the consumer is built, W9-S).
 *   <li>{@code backfill.*} — the operator historical backfill (T8): {@code enabled} (default false) and the restartable
 *       {@code run-key}.
 *   <li>{@code baseline-client.*} — the exams-api {@code assessment.get-historical-results-baseline} v1 client: base
 *       URL, page size (1..20, default 20), caller id (default {@code platform-assessment}) and the Stage-1 credential,
 *       which is environment-only ({@code KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL}) with an empty default: a client
 *       built with it empty refuses to start.
 *   <li>{@code attempt-routes.enabled} / {@code results-route.enabled} — the W9-P transport switches (default false).
 * </ul>
 *
 * <p>The four jdbc-url keys ({@code datasource}, {@code grading-datasource}, {@code backfill-datasource}, {@code
 * pinning.backbone-reader-datasource}) are documented in {@code application.yml} as comments only and never declared
 * with an empty default (an empty-string default would wrongly activate a conditional bean).
 */
@ConfigurationProperties(prefix = "kpss.platform.assessment")
public record AssessmentProperties(
    Datasource datasource,
    Datasource gradingDatasource,
    Datasource backfillDatasource,
    Pinning pinning,
    Backfill backfill,
    BaselineClient baselineClient,
    Switch attemptRoutes,
    Switch resultsRoute) {

  /** Default and maximum baseline page size ({@code assessment.get-historical-results-baseline} v1 accepts 1..20). */
  public static final int MAX_BASELINE_PAGE_SIZE = 20;

  /** The default baseline caller id (the only caller exams-api's ceiling admits, T9). */
  public static final String DEFAULT_BASELINE_CALLER_ID = "platform-assessment";

  @ConstructorBinding
  public AssessmentProperties {
    datasource = datasource != null ? datasource : unset(4);
    gradingDatasource = gradingDatasource != null ? gradingDatasource : unset(2);
    backfillDatasource = backfillDatasource != null ? backfillDatasource : unset(2);
    pinning = pinning != null ? pinning : new Pinning(false, null);
    backfill = backfill != null ? backfill : new Backfill(false, null);
    baselineClient =
        baselineClient != null ? baselineClient : new BaselineClient(null, MAX_BASELINE_PAGE_SIZE, DEFAULT_BASELINE_CALLER_ID, null);
    attemptRoutes = attemptRoutes != null ? attemptRoutes : new Switch(false);
    resultsRoute = resultsRoute != null ? resultsRoute : new Switch(false);
  }

  /** The runtime datastore only; everything else at its default. */
  public AssessmentProperties(Datasource datasource) {
    this(datasource, null, null, null, null, null, null, null);
  }

  static Datasource unset(int pool) {
    return new Datasource(null, null, null, AssessmentSchema.CANONICAL, pool, 10, 30);
  }

  public boolean isConfigured() {
    return datasource.hasJdbcUrl();
  }

  /**
   * One Assessment datastore boundary. For {@code datasource} the role is {@code kpss_assessment_app}, for {@code
   * grading-datasource} {@code kpss_assessment_grader}, for {@code backfill-datasource} {@code kpss_assessment_backfill}
   * — see V021 §7 for their exact, least-privilege grants.
   */
  public record Datasource(
      String jdbcUrl,
      String username,
      String password,
      @DefaultValue("assessment") String schema,
      @DefaultValue("4") int maxPoolSize,
      @DefaultValue("10") int connectTimeoutSeconds,
      @DefaultValue("30") int socketTimeoutSeconds) {

    public boolean hasJdbcUrl() {
      return jdbcUrl != null && !jdbcUrl.isBlank();
    }

    /** Never prints the password. */
    @Override
    public String toString() {
      return "Datasource[jdbcUrl=" + (hasJdbcUrl() ? "<set>" : "<unset>") + ", username=" + username + ", schema=" + schema + "]";
    }
  }

  /**
   * The T5 pinning consumer ({@code kpss.platform.assessment.pinning.*}).
   *
   * @param enabled the explicit switch (default {@code false})
   * @param backboneReaderDatasource the dedicated read-only backbone pool — never the runtime pool or an assessment pool
   */
  public record Pinning(boolean enabled, BackboneReaderDatasource backboneReaderDatasource) {

    public Pinning {
      backboneReaderDatasource = backboneReaderDatasource != null ? backboneReaderDatasource : new BackboneReaderDatasource(null, null, null);
    }
  }

  /** The read-only backbone pool ({@code pinning.backbone-reader-datasource.*}): SELECT on the backbone table only. */
  public record BackboneReaderDatasource(String jdbcUrl, String username, String password) {

    public boolean hasJdbcUrl() {
      return jdbcUrl != null && !jdbcUrl.isBlank();
    }

    /** Never prints the password. */
    @Override
    public String toString() {
      return "BackboneReaderDatasource[jdbcUrl=" + (hasJdbcUrl() ? "<set>" : "<unset>") + ", username=" + username + "]";
    }
  }

  /**
   * The operator historical backfill ({@code kpss.platform.assessment.backfill.*}).
   *
   * @param enabled the explicit operator switch (default {@code false})
   * @param runKey the restartable run key (1-200 characters; required by the runner when enabled)
   */
  public record Backfill(boolean enabled, String runKey) {

    public boolean hasRunKey() {
      return runKey != null && !runKey.isBlank();
    }
  }

  /**
   * The exams-api baseline client ({@code kpss.platform.assessment.baseline-client.*}).
   *
   * @param baseUrl the exams-api base URL (unset = no client can be built)
   * @param pageSize users per page, 1..20 (default 20)
   * @param callerId the Stage-1 caller id (default {@code platform-assessment})
   * @param credential the Stage-1 credential — environment only, never committed; empty = the client refuses to start
   */
  public record BaselineClient(
      String baseUrl,
      @DefaultValue("20") int pageSize,
      @DefaultValue("platform-assessment") String callerId,
      String credential) {

    public boolean hasCredential() {
      return credential != null && !credential.isBlank();
    }

    /** True iff {@code pageSize} is inside the contract's 1..20 range. */
    public boolean pageSizeInRange() {
      return pageSize >= 1 && pageSize <= MAX_BASELINE_PAGE_SIZE;
    }

    /** Never prints the credential. */
    @Override
    public String toString() {
      return "BaselineClient[baseUrl=" + baseUrl + ", pageSize=" + pageSize + ", callerId=" + callerId + ", credential="
          + (hasCredential() ? "<set>" : "<unset>") + "]";
    }
  }

  /** An off-by-default switch ({@code attempt-routes.enabled}, {@code results-route.enabled}). */
  public record Switch(boolean enabled) {}
}
