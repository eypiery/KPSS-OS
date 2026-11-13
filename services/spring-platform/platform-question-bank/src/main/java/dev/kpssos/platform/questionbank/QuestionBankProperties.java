package dev.kpssos.platform.questionbank;

import org.springframework.boot.context.properties.ConfigurationProperties;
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
 */
@ConfigurationProperties(prefix = "kpss.platform.questionbank")
public record QuestionBankProperties(Datasource datasource, Datasource secureDatasource) {

  public QuestionBankProperties {
    datasource = datasource != null ? datasource : unset(4);
    secureDatasource = secureDatasource != null ? secureDatasource : unset(2);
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
}
