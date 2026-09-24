package dev.kpssos.platform.curriculum;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Curriculum Registry context configuration ({@code kpss.platform.curriculum.*}).
 *
 * <p>The context's beans are wired only when {@code datasource.jdbc-url} is present (the same
 * discipline the foundation uses for the event backbone, and Account Lifecycle for its own
 * context). Absent = the context is not active and contributes no readiness check.
 *
 * <p>Provider-neutral: no host is hard-coded, no secret is committed. The datastore identity is
 * the context's OWN non-privileged runtime role; it authenticates as that role and pins {@code
 * search_path} to its OWN schema. It is NOT the foundation runtime DataSource.
 */
@ConfigurationProperties(prefix = "kpss.platform.curriculum")
public record CurriculumRegistryProperties(Datasource datasource) {

  public CurriculumRegistryProperties {
    datasource = datasource != null ? datasource : new Datasource(null, null, null, "curriculum_registry", 4, 10, 30);
  }

  public boolean isConfigured() {
    return datasource != null && datasource.jdbcUrl() != null && !datasource.jdbcUrl().isBlank();
  }

  /**
   * The Curriculum Registry runtime datastore boundary. {@code role} is the context's own
   * non-privileged application role — SELECT + INSERT on its three curriculum tables (no
   * UPDATE/DELETE — the tables are append-only/immutable-on-publish), plus SELECT/INSERT/UPDATE
   * on its own outbox table (UPDATE only for the relay's mark-processed / mark-failed). {@code
   * schema} defaults to the canonical {@code curriculum_registry} name.
   */
  public record Datasource(
      String jdbcUrl,
      String username,
      String password,
      @DefaultValue("curriculum_registry") String schema,
      @DefaultValue("4") int maxPoolSize,
      @DefaultValue("10") int connectTimeoutSeconds,
      @DefaultValue("30") int socketTimeoutSeconds) {}
}
