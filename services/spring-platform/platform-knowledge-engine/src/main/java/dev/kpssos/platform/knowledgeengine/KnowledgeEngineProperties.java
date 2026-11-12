package dev.kpssos.platform.knowledgeengine;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Knowledge Engine context configuration ({@code kpss.platform.knowledgeengine.*}).
 *
 * <p>The context's beans are wired only when {@code datasource.jdbc-url} is present (the same
 * discipline every other Spring context uses). Absent = the context is not active and contributes
 * no readiness check.
 */
@ConfigurationProperties(prefix = "kpss.platform.knowledgeengine")
public record KnowledgeEngineProperties(Datasource datasource) {

  public KnowledgeEngineProperties {
    datasource = datasource != null ? datasource : new Datasource(null, null, null, KnowledgeEngineSchema.CANONICAL, 4, 10, 30);
  }

  public boolean isConfigured() {
    return datasource != null && datasource.jdbcUrl() != null && !datasource.jdbcUrl().isBlank();
  }

  /**
   * The Knowledge Engine runtime datastore boundary. {@code username} is the context's own
   * non-privileged application role ({@code kpss_knowledge_engine_app}) — see V016 for its exact,
   * least-privilege grants.
   */
  public record Datasource(
      String jdbcUrl,
      String username,
      String password,
      @DefaultValue("knowledge_engine") String schema,
      @DefaultValue("4") int maxPoolSize,
      @DefaultValue("10") int connectTimeoutSeconds,
      @DefaultValue("30") int socketTimeoutSeconds) {}
}
