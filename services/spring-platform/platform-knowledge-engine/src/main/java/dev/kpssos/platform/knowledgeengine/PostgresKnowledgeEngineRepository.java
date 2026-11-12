package dev.kpssos.platform.knowledgeengine;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import java.time.ZoneOffset;
import java.util.Objects;
import java.util.OptionalInt;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link KnowledgeEngineRepository}, bound to the Knowledge Engine context's
 * OWN {@code ContextBoundDataSource} ({@code search_path} pinned to {@code knowledge_engine},
 * non-privileged role). It never reaches the foundation {@code RuntimeDatabase} or a sibling schema.
 *
 * <p>Explicit SQL only ({@link JdbcClient}); no JPA / Hibernate. Table names are only ever taken
 * from the closed {@link KnowledgeEngineSchema} set — never from caller text. There is no update or
 * delete path on a ContentVersion: immutable, matching the V016 trigger and the runtime role's
 * missing grants (defence in depth).
 */
public class PostgresKnowledgeEngineRepository implements KnowledgeEngineRepository {

  private final JdbcClient jdbc;
  private final OutboxStore outboxStore;
  private final TransactionTemplate tx;

  public PostgresKnowledgeEngineRepository(DataSource dataSource, OutboxStore outboxStore) {
    this.jdbc = JdbcClient.create(dataSource);
    this.outboxStore = outboxStore;
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    // REQUIRED, not REQUIRES_NEW: a later-slice caller that already runs a transaction on this same
    // DataSource (W5-F: advance the backfill checkpoint in the SAME tx as the page it covers) must have
    // this insert + outbox row join it, so an outer rollback leaves no committed ContentVersion behind.
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRED);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
  }

  @Override
  public long countRows(String table) {
    if (!KnowledgeEngineSchema.isKnownTable(table)) {
      throw new IllegalArgumentException("not a knowledge_engine table");
    }
    return jdbc.sql("SELECT count(*)::bigint FROM knowledge_engine." + table).query(Long.class).single();
  }

  @Override
  public OptionalInt latestPublishSequence(String artifactKind, UUID artifactId) {
    Integer latest =
        jdbc.sql(
                "SELECT COALESCE(max(publish_sequence), 0) FROM knowledge_engine.content_version"
                    + " WHERE artifact_kind = ? AND artifact_id = ?::uuid")
            .params(artifactKind, artifactId.toString())
            .query(Integer.class)
            .single();
    return latest == null || latest == 0 ? OptionalInt.empty() : OptionalInt.of(latest);
  }

  @Override
  public void appendContentVersion(ContentVersionRecord version, OutboxEnvelope publishedEvent) {
    Objects.requireNonNull(version, "version");
    Objects.requireNonNull(publishedEvent, "publishedEvent");
    tx.executeWithoutResult(
        status -> {
          jdbc.sql(
                  "INSERT INTO knowledge_engine.content_version"
                      + " (id, artifact_kind, artifact_id, publish_sequence, legacy_semver, body, content_hash,"
                      + "  origin, published_at, published_at_source)"
                      + " VALUES (?::uuid, ?, ?::uuid, ?, ?, ?::jsonb, ?, ?, ?, ?)")
              .params(
                  version.id().toString(),
                  version.artifactKind(),
                  version.artifactId().toString(),
                  version.publishSequence(),
                  version.legacySemver(),
                  version.bodyJson(),
                  version.contentHash(),
                  version.origin(),
                  version.publishedAt().atOffset(ZoneOffset.UTC),
                  version.publishedAtSource())
              .update();
          outboxStore.append(publishedEvent);
        });
  }
}
