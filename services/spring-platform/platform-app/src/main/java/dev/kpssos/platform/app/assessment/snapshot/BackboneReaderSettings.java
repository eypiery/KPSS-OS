package dev.kpssos.platform.app.assessment.snapshot;

import dev.kpssos.platform.foundation.persistence.PostgresJdbcUrlSafety;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import org.springframework.core.env.Environment;

/**
 * The dedicated read-only backbone pool of Assessment pinning, {@code
 * kpss.platform.assessment.pinning.backbone-reader-datasource.{jdbc-url,username,password}} (WAVE9_EXECUTION_BRIEF §2.1
 * T4 / T5). The keys are declared by W9-A (the jdbc-url as a comment only); this class reads them from the environment
 * and refuses, before any connection exists:
 *
 * <ul>
 *   <li>a missing or blank jdbc-url or username ({@code pinning.enabled=true} without its reader pool → the consumer
 *       refuses to start);
 *   <li>a URL carrying an identity, timeout or security override (the bound-context URL rule);
 *   <li>a reader identity equal to the RUNTIME pool, the foundation backbone WRITER pool, or ANY Assessment pool
 *       ({@code datasource}, {@code grading-datasource}, {@code backfill-datasource}): the reader pool is never one of
 *       those (the W6-R rule).
 * </ul>
 */
public record BackboneReaderSettings(String jdbcUrl, String username, String password) {

  public static final String PREFIX = "kpss.platform.assessment.pinning.backbone-reader-datasource";
  public static final String JDBC_URL = PREFIX + ".jdbc-url";
  public static final String USERNAME = PREFIX + ".username";
  public static final String PASSWORD = PREFIX + ".password";

  /** The pools the reader identity must never equal: label → username key. */
  static final Map<String, String> FORBIDDEN_IDENTITIES;

  static {
    Map<String, String> m = new LinkedHashMap<>();
    m.put("the runtime pool", "spring.datasource.username");
    m.put("the foundation backbone writer pool", "kpss.platform.backbone.username");
    m.put("the assessment runtime pool", "kpss.platform.assessment.datasource.username");
    m.put("the assessment grading pool", "kpss.platform.assessment.grading-datasource.username");
    m.put("the assessment backfill pool", "kpss.platform.assessment.backfill-datasource.username");
    FORBIDDEN_IDENTITIES = Map.copyOf(m);
  }

  public BackboneReaderSettings {
    Objects.requireNonNull(jdbcUrl, "jdbcUrl");
    Objects.requireNonNull(username, "username");
    password = password == null ? "" : password;
  }

  /**
   * The reader settings, or a refusal ({@link IllegalStateException}) naming the offending KEY — never a URL, a
   * username or a password.
   */
  public static BackboneReaderSettings require(Environment env) {
    Objects.requireNonNull(env, "env");
    String url = env.getProperty(JDBC_URL);
    if (url == null || url.isBlank()) {
      throw new IllegalStateException(
          "kpss.platform.assessment.pinning.enabled=true but " + JDBC_URL + " is not set: the pinning consumer refuses to start");
    }
    String user = env.getProperty(USERNAME);
    if (user == null || user.isBlank()) {
      throw new IllegalStateException(
          "kpss.platform.assessment.pinning.enabled=true but " + USERNAME + " is not set: the pinning consumer refuses to start");
    }
    PostgresJdbcUrlSafety.requireNoBoundContextIdentityOverride(url, JDBC_URL);
    for (Map.Entry<String, String> forbidden : FORBIDDEN_IDENTITIES.entrySet()) {
      String other = env.getProperty(forbidden.getValue());
      if (other != null && !other.isBlank() && other.strip().equalsIgnoreCase(user.strip())) {
        throw new IllegalStateException(
            USERNAME + " names the same database role as " + forbidden.getValue()
                + ": the pinning backbone reader pool is never " + forbidden.getKey() + "; the consumer refuses to start");
      }
    }
    return new BackboneReaderSettings(url.strip(), user.strip(), env.getProperty(PASSWORD, ""));
  }

  /** Never prints the URL or the credential. */
  @Override
  public String toString() {
    return "BackboneReaderSettings[" + PREFIX + "]";
  }
}
