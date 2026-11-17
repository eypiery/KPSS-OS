package dev.kpssos.platform.knowledgeengine.delivery;

import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter of {@link ContentVersionDeliveryQueryService.Reader} (WAVE6_EXECUTION_BRIEF §4 W6-S), bound to the
 * Knowledge Engine context's OWN runtime pool ({@code knowledgeEngineDataSource}: role {@code kpss_knowledge_engine_app},
 * SELECT on {@code content_version} per V016:668, {@code search_path} pinned to {@code knowledge_engine}).
 *
 * <p>It SELECTs from exactly ONE table, {@code knowledge_engine.content_version}, and never writes. In particular it
 * reads no {@code knowledge_engine.edge} row (C7 no-edge rule) and no mirror table. Every snapshot is ONE read-only
 * REPEATABLE READ transaction, so a page row and the block rows it is resolved against describe the same instant.
 *
 * <p>Ids reach SQL only as bound parameters after validation (lowercase UUID text — no comma, no quote); the block-id set
 * is one bound parameter split server-side and cast to {@code uuid[]}.
 */
public final class PostgresContentVersionDeliveryReader implements ContentVersionDeliveryQueryService.Reader {

  private static final Pattern LOWER_UUID = Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");

  private static final String CONTENT_VERSION =
      "SELECT id::text AS id, artifact_kind, artifact_id::text AS artifact_id, publish_sequence, body::text AS body,"
          + " content_hash FROM knowledge_engine.content_version WHERE id = ?::uuid";

  private static final String BLOCK_CONTENT_VERSIONS =
      "SELECT id::text AS id, artifact_id::text AS artifact_id, publish_sequence, legacy_semver"
          + " FROM knowledge_engine.content_version"
          + " WHERE artifact_kind = 'block' AND artifact_id = ANY (string_to_array(?, ',')::uuid[])"
          + " ORDER BY artifact_id, publish_sequence, id";

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public PostgresContentVersionDeliveryReader(DataSource dataSource) {
    Objects.requireNonNull(dataSource, "dataSource");
    this.jdbc = JdbcClient.create(dataSource);
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    this.tx.setReadOnly(true);
  }

  @Override
  public <T> T snapshot(Function<ContentVersionDeliveryQueryService.Reader.Snapshot, T> work) {
    Objects.requireNonNull(work, "work");
    return tx.execute(status -> work.apply(new JdbcSnapshot()));
  }

  private final class JdbcSnapshot implements ContentVersionDeliveryQueryService.Reader.Snapshot {

    @Override
    public Optional<ContentVersionDeliveryQueryService.StoredContentVersion> contentVersion(String contentVersionId) {
      requireLowerUuid(contentVersionId);
      return jdbc.sql(CONTENT_VERSION)
          .param(contentVersionId)
          .query(
              (rs, n) ->
                  new ContentVersionDeliveryQueryService.StoredContentVersion(
                      rs.getString("id"),
                      rs.getString("artifact_kind"),
                      rs.getString("artifact_id"),
                      rs.getLong("publish_sequence"),
                      rs.getString("body"),
                      rs.getString("content_hash")))
          .optional();
    }

    @Override
    public List<PageBlockResolver.BlockCvRow> blockContentVersions(Set<String> blockIds) {
      Objects.requireNonNull(blockIds, "blockIds");
      if (blockIds.isEmpty()) return List.of();
      for (String id : blockIds) requireLowerUuid(id);
      return jdbc.sql(BLOCK_CONTENT_VERSIONS)
          .param(String.join(",", blockIds))
          .query(
              (rs, n) ->
                  new PageBlockResolver.BlockCvRow(
                      rs.getString("id"), rs.getString("artifact_id"), rs.getLong("publish_sequence"), rs.getString("legacy_semver")))
          .list();
    }
  }

  private static void requireLowerUuid(String id) {
    if (id == null || !LOWER_UUID.matcher(id).matches()) {
      throw new IllegalArgumentException("a content id must be a lowercase canonical UUID");
    }
  }
}
