package dev.kpssos.platform.knowledgeengine;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Knowledge Engine context configuration ({@code kpss.platform.knowledgeengine.*}).
 *
 * <p>The context's beans are wired only when {@code datasource.jdbc-url} is present (the same
 * discipline every other Spring context uses). Absent = the context is not active and contributes
 * no readiness check.
 *
 * <p>{@code backfill} is the OPERATOR one-shot authoring backfill (W5-F, wired by W5-W in the
 * composition root). It is OFF by default and never runs on a normal boot: it is wired only when the
 * context is active AND {@code backfill.enabled=true}; it then requires its own import-only
 * DataSource ({@code backfill.datasource.*}, role {@code kpss_knowledge_engine_backfill}), a local
 * exporter snapshot directory and a run key. Setting {@code backfill.datasource.*} alone opens no
 * connection. Before importing, the runner verifies that identity against its exact V016 boundary
 * ({@link KnowledgeEngineBackfillPrivilegeGuard}, W5-W2) and refuses to run on any drift.
 */
@ConfigurationProperties(prefix = "kpss.platform.knowledgeengine")
public record KnowledgeEngineProperties(Datasource datasource, Backfill backfill) {

  public KnowledgeEngineProperties {
    datasource = datasource != null ? datasource : unset(4);
    backfill = backfill != null ? backfill : new Backfill(false, null, null, null, Backfill.DEFAULT_PAGE_LIMIT, Backfill.DEFAULT_PUBLICATION_BATCH);
  }

  static Datasource unset(int pool) {
    return new Datasource(null, null, null, KnowledgeEngineSchema.CANONICAL, pool, 10, 30);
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
      @DefaultValue("30") int socketTimeoutSeconds) {

    public boolean hasJdbcUrl() {
      return jdbcUrl != null && !jdbcUrl.isBlank();
    }
  }

  /**
   * The operator authoring backfill ({@code kpss.platform.knowledgeengine.backfill.*}).
   *
   * @param enabled the explicit operator switch (default {@code false}); nothing below is read or opened while it is off
   * @param datasource the import-only DataSource ({@code kpss_knowledge_engine_backfill}: SELECT + INSERT on the mirror,
   *     never UPDATE / DELETE — V016)
   * @param snapshotDirectory a LOCAL directory of exporter page files ({@code scripts/ke/export-authoring-snapshot.ts})
   * @param runKey the restartable run key (1-200 characters); a completed key is a verified no-op
   * @param pageLimit snapshot page size requested from the source (1-1000)
   * @param publicationBatch artifacts per baseline commit unit (>= 1)
   */
  public record Backfill(
      boolean enabled,
      Datasource datasource,
      String snapshotDirectory,
      String runKey,
      @DefaultValue("1000") int pageLimit,
      @DefaultValue("200") int publicationBatch) {

    public static final int DEFAULT_PAGE_LIMIT = 1000;
    public static final int DEFAULT_PUBLICATION_BATCH = 200;

    public Backfill {
      datasource = datasource != null ? datasource : unset(2);
    }
  }
}
