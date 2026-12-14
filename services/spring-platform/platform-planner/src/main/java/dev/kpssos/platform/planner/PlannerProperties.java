package dev.kpssos.platform.planner;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Planner context configuration ({@code kpss.platform.planner.*}, WAVE8_EXECUTION_BRIEF §4 W8-A). Every key is final in
 * R1: the R2 composition (W8-H) adds none.
 *
 * <ul>
 *   <li>{@code datasource.*} — the runtime datastore ({@code kpss_planner_app}). The context's beans are wired only when
 *       {@code datasource.jdbc-url} is present (the discipline every Spring context uses); absent = the context is not
 *       active, contributes no readiness check and opens no connection. Off by default.
 *   <li>{@code backfill.*} — the OPERATOR baseline backfill (W8-E, wired by W8-H). {@code enabled} is {@code false} by
 *       default and nothing is read or opened while it is off. {@code run-key} is the restartable run key. {@code
 *       datasource.*} is the optional backfill DataSource ({@code kpss_planner_backfill}, V020: SELECT + INSERT + UPDATE
 *       on the two mirrors, SELECT + INSERT on the sealed records, the post-seal log (MIGRATION_BASELINE rows only) and
 *       the quarantine, SELECT + INSERT + UPDATE on run / checkpoint, nothing on the shadow tables); its identity is verified by {@link
 *       PlannerRuntimePrivilegeGuard} at {@link PlannerRuntimePrivilegeGuard.Boundary#BACKFILL} before anything is
 *       imported. Setting it alone wires nothing.
 *   <li>{@code baseline-client.*} — the planner-api {@code planner.get-planner-baseline} v1 client (W8-H): base URL, page
 *       size (1..10, default 10), caller id (default {@code platform-planner}) and the Stage-1 credential, which is
 *       environment-only ({@code KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL}) with an empty default: a client built with it
 *       empty refuses to start.
 *   <li>{@code shadow.max-hold-passes} — how many consumer passes a learner stream may HOLD on a sequence gap before
 *       {@code SEQUENCE_GAP} is filed and the stream halts (default 20). The shadow consumer is never wired in main
 *       (T12); tests and the W8-X driver read this bound.
 * </ul>
 */
@ConfigurationProperties(prefix = "kpss.platform.planner")
public record PlannerProperties(Datasource datasource, Backfill backfill, BaselineClient baselineClient, Shadow shadow) {

  /** Default and maximum baseline page size ({@code planner.get-planner-baseline} v1 accepts 1..10). */
  public static final int MAX_BASELINE_PAGE_SIZE = 10;

  /** The default baseline caller id (the only caller planner-api's ceiling admits, T6). */
  public static final String DEFAULT_BASELINE_CALLER_ID = "platform-planner";

  /** The default hold bound of a learner stream. */
  public static final int DEFAULT_MAX_HOLD_PASSES = 20;

  @ConstructorBinding
  public PlannerProperties {
    datasource = datasource != null ? datasource : unset(4);
    backfill = backfill != null ? backfill : new Backfill(false, null, null);
    baselineClient =
        baselineClient != null ? baselineClient : new BaselineClient(null, MAX_BASELINE_PAGE_SIZE, DEFAULT_BASELINE_CALLER_ID, null);
    shadow = shadow != null ? shadow : new Shadow(DEFAULT_MAX_HOLD_PASSES);
  }

  /** The runtime datastore only; everything else at its default. */
  public PlannerProperties(Datasource datasource) {
    this(datasource, null, null, null);
  }

  static Datasource unset(int pool) {
    return new Datasource(null, null, null, PlannerSchema.CANONICAL, pool, 10, 30);
  }

  public boolean isConfigured() {
    return datasource.hasJdbcUrl();
  }

  /**
   * One Planner datastore boundary. For {@code datasource}, {@code username} is the runtime role {@code
   * kpss_planner_app}; for {@code backfill.datasource} it is {@code kpss_planner_backfill} — see V020 for their exact,
   * least-privilege grants.
   */
  public record Datasource(
      String jdbcUrl,
      String username,
      String password,
      @DefaultValue("planner") String schema,
      @DefaultValue("4") int maxPoolSize,
      @DefaultValue("10") int connectTimeoutSeconds,
      @DefaultValue("30") int socketTimeoutSeconds) {

    public boolean hasJdbcUrl() {
      return jdbcUrl != null && !jdbcUrl.isBlank();
    }

    /** Never prints the password. */
    @Override
    public String toString() {
      return "Datasource[jdbcUrl=" + (hasJdbcUrl() ? "<set>" : "<unset>") + ", username=" + username + ", password="
          + (password != null && !password.isEmpty() ? "<set>" : "<unset>") + ", schema=" + schema + ", maxPoolSize="
          + maxPoolSize + "]";
    }
  }

  /**
   * The operator baseline backfill ({@code kpss.platform.planner.backfill.*}).
   *
   * @param enabled the explicit operator switch (default {@code false})
   * @param runKey the restartable run key (1-200 characters; required by the runner when enabled)
   * @param datasource the optional backfill DataSource ({@code kpss_planner_backfill})
   */
  public record Backfill(boolean enabled, String runKey, Datasource datasource) {

    public Backfill {
      datasource = datasource != null ? datasource : unset(2);
    }

    public boolean hasRunKey() {
      return runKey != null && !runKey.isBlank();
    }
  }

  /**
   * The planner-api baseline client ({@code kpss.platform.planner.baseline-client.*}).
   *
   * @param baseUrl the planner-api base URL (unset = no client can be built)
   * @param pageSize learners per page, 1..10 (default 10)
   * @param callerId the Stage-1 caller id (default {@code platform-planner})
   * @param credential the Stage-1 credential — environment only, never committed; empty = the client refuses to start
   */
  public record BaselineClient(
      String baseUrl,
      @DefaultValue("10") int pageSize,
      @DefaultValue("platform-planner") String callerId,
      String credential) {

    public boolean hasCredential() {
      return credential != null && !credential.isBlank();
    }

    /** True iff {@code pageSize} is inside the contract's 1..10 range. */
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

  /**
   * The shadow consumer bounds ({@code kpss.platform.planner.shadow.*}).
   *
   * @param maxHoldPasses passes a learner stream may HOLD on a sequence gap before {@code SEQUENCE_GAP} (default 20)
   */
  public record Shadow(@DefaultValue("20") int maxHoldPasses) {}
}
