package dev.kpssos.platform.learning;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Learning context configuration ({@code kpss.platform.learning.*}, WAVE7_EXECUTION_BRIEF §4 W7-A). Every key is
 * final in R1: the R2 composition (W7-H) adds none.
 *
 * <ul>
 *   <li>{@code datasource.*} — the runtime datastore ({@code kpss_learning_app}). The context's beans are wired only
 *       when {@code datasource.jdbc-url} is present (the discipline every Spring context uses); absent = the context
 *       is not active, contributes no readiness check and opens no connection. Off by default.
 *   <li>{@code backfill.*} — the OPERATOR baseline backfill (W7-E, wired by W7-H). {@code enabled} is {@code false}
 *       by default and nothing is read or opened while it is off. {@code run-key} is the restartable run key. {@code
 *       datasource.*} is the optional backfill DataSource ({@code kpss_learning_backfill}, V019: SELECT + INSERT on the
 *       append-only tables, SELECT + INSERT + UPDATE + DELETE on mirrors / knowledge / SR / progress state for upsert
 *       and per-user re-baseline, UPDATE on run / checkpoint, nothing on the shadow tables); its identity is verified by {@link
 *       LearningRuntimePrivilegeGuard} at {@link LearningRuntimePrivilegeGuard.Boundary#BACKFILL} before anything is
 *       imported (the Knowledge Engine backfill precedent). Setting it alone wires nothing.
 *   <li>{@code baseline-client.*} — the progress-api {@code progress.get-learning-baseline} v1 client (W7-H): base
 *       URL, page size (1..20, default 20), caller id (default {@code platform-learning}) and the Stage-1 credential,
 *       which is environment-only ({@code KPSS_PLATFORM_LEARNING_BASELINE_CREDENTIAL}) with an empty default: a client
 *       built with it empty refuses to start.
 *   <li>{@code shadow.max-hold-passes} — how many consumer passes a learner stream may HOLD on a sequence gap before
 *       {@code SEQUENCE_GAP} is filed and the stream halts (T5, default 20). The shadow consumer is never wired in
 *       main (T12); tests and the W7-X driver read this bound.
 * </ul>
 */
@ConfigurationProperties(prefix = "kpss.platform.learning")
public record LearningProperties(Datasource datasource, Backfill backfill, BaselineClient baselineClient, Shadow shadow) {

  /** Default and maximum baseline page size ({@code progress.get-learning-baseline} v1 accepts 1..20). */
  public static final int MAX_BASELINE_PAGE_SIZE = 20;

  /** The default baseline caller id (the only caller progress-api's ceiling admits). */
  public static final String DEFAULT_BASELINE_CALLER_ID = "platform-learning";

  /** The default hold bound of a learner stream (T5). */
  public static final int DEFAULT_MAX_HOLD_PASSES = 20;

  @ConstructorBinding
  public LearningProperties {
    datasource = datasource != null ? datasource : unset(4);
    backfill = backfill != null ? backfill : new Backfill(false, null, null);
    baselineClient =
        baselineClient != null ? baselineClient : new BaselineClient(null, MAX_BASELINE_PAGE_SIZE, DEFAULT_BASELINE_CALLER_ID, null);
    shadow = shadow != null ? shadow : new Shadow(DEFAULT_MAX_HOLD_PASSES);
  }

  /** The runtime datastore only; everything else at its default. */
  public LearningProperties(Datasource datasource) {
    this(datasource, null, null, null);
  }

  static Datasource unset(int pool) {
    return new Datasource(null, null, null, LearningSchema.CANONICAL, pool, 10, 30);
  }

  public boolean isConfigured() {
    return datasource.hasJdbcUrl();
  }

  /**
   * One Learning datastore boundary. For {@code datasource}, {@code username} is the runtime role {@code
   * kpss_learning_app}; for {@code backfill.datasource} it is {@code kpss_learning_backfill} — see V019 for their
   * exact, least-privilege grants.
   */
  public record Datasource(
      String jdbcUrl,
      String username,
      String password,
      @DefaultValue("learning") String schema,
      @DefaultValue("4") int maxPoolSize,
      @DefaultValue("10") int connectTimeoutSeconds,
      @DefaultValue("30") int socketTimeoutSeconds) {

    public boolean hasJdbcUrl() {
      return jdbcUrl != null && !jdbcUrl.isBlank();
    }
  }

  /**
   * The operator baseline backfill ({@code kpss.platform.learning.backfill.*}).
   *
   * @param enabled the explicit operator switch (default {@code false})
   * @param runKey the restartable run key (1-200 characters; required by the runner when enabled)
   * @param datasource the optional backfill DataSource ({@code kpss_learning_backfill})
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
   * The progress-api baseline client ({@code kpss.platform.learning.baseline-client.*}).
   *
   * @param baseUrl the progress-api base URL (unset = no client can be built)
   * @param pageSize learners per page, 1..20 (default 20)
   * @param callerId the Stage-1 caller id (default {@code platform-learning})
   * @param credential the Stage-1 credential — environment only, never committed; empty = the client refuses to start
   */
  public record BaselineClient(
      String baseUrl,
      @DefaultValue("20") int pageSize,
      @DefaultValue("platform-learning") String callerId,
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

  /**
   * The shadow consumer bounds ({@code kpss.platform.learning.shadow.*}).
   *
   * @param maxHoldPasses passes a learner stream may HOLD on a sequence gap before {@code SEQUENCE_GAP} (default 20)
   */
  public record Shadow(@DefaultValue("20") int maxHoldPasses) {}
}
