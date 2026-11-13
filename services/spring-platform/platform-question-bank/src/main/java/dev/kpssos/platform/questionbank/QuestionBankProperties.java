package dev.kpssos.platform.questionbank;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Question Bank context configuration ({@code kpss.platform.questionbank.*}).
 *
 * <p>The context's beans are wired only when {@code datasource.jdbc-url} is present (the same
 * discipline every other Spring context uses). Absent = the context is not active and contributes no
 * readiness check.
 *
 * <p>{@code secure-datasource} is the OPTIONAL answer-key reader (decision T6). It is wired only when
 * the context itself is active AND {@code secure-datasource.jdbc-url} is present; it is not set by
 * default (its transport is a later wave) and is never part of readiness.
 *
 * <p>{@code baseline-import} is the OPERATOR one-shot W5-N baseline import (WAVE5_EXECUTION_BRIEF §7 W5-8 (a), wired by
 * the composition root). It is OFF by default and never runs on a normal boot: it is wired only when the context is
 * active AND {@code baseline-import.enabled=true}; it then imports the checked-in {@code @kpss/study-content} pool once
 * at startup through the context's OWN runtime pool (idempotent: an already-imported revision writes nothing).
 */
@ConfigurationProperties(prefix = "kpss.platform.questionbank")
public record QuestionBankProperties(Datasource datasource, Datasource secureDatasource, BaselineImport baselineImport) {

  @ConstructorBinding
  public QuestionBankProperties {
    datasource = datasource != null ? datasource : unset(4);
    secureDatasource = secureDatasource != null ? secureDatasource : unset(2);
    baselineImport = baselineImport != null ? baselineImport : new BaselineImport(false, null);
  }

  /** The two datastores only; the baseline import stays off. */
  public QuestionBankProperties(Datasource datasource, Datasource secureDatasource) {
    this(datasource, secureDatasource, null);
  }

  private static Datasource unset(int pool) {
    return new Datasource(null, null, null, QuestionBankSchema.CANONICAL, pool, 10, 30);
  }

  public boolean isConfigured() {
    return datasource.jdbcUrl() != null && !datasource.jdbcUrl().isBlank();
  }

  public boolean isSecureReaderConfigured() {
    return isConfigured() && secureDatasource.jdbcUrl() != null && !secureDatasource.jdbcUrl().isBlank();
  }

  /**
   * One Question Bank datastore boundary. For {@code datasource}, {@code username} is the runtime
   * role {@code kpss_question_bank_app}; for {@code secure-datasource} it is {@code
   * kpss_question_bank_secure} — see V017 for their exact, least-privilege grants.
   */
  public record Datasource(
      String jdbcUrl,
      String username,
      String password,
      @DefaultValue("question_bank") String schema,
      @DefaultValue("4") int maxPoolSize,
      @DefaultValue("10") int connectTimeoutSeconds,
      @DefaultValue("30") int socketTimeoutSeconds) {}

  /**
   * The operator baseline import ({@code kpss.platform.questionbank.baseline-import.*}).
   *
   * @param enabled the explicit operator switch (default {@code false}); nothing is read or written while it is off
   * @param resource an optional classpath pool file ({@code baseline/study-content-pool.<revision>.json}); unset = the
   *     revision named by {@code baseline/study-content-pool.current}
   */
  public record BaselineImport(boolean enabled, String resource) {

    /** True iff a specific pool file (rather than the current pointer) is configured. */
    public boolean hasResource() {
      return resource != null && !resource.isBlank();
    }
  }
}
