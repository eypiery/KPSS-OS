package dev.kpssos.platform.knowledgeengine.application.review;

import dev.kpssos.platform.knowledgeengine.domain.ContentRef;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The read-only SQL of the W5-G2 review / validation applies over the {@code knowledge_engine} mirror (the reads Core's
 * {@code DrizzleReviewService} / {@code DrizzleValidationService} base their decisions on). Joins the apply transaction;
 * table names only from the closed {@link ContentRef#TABLES} list.
 */
final class ReviewMirror {

  private static final String KE = "knowledge_engine.";

  private final JdbcClient jdbc;

  ReviewMirror(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** True iff the referenced artifact row exists (Core: the validation snapshot loads, i.e. is not {@code null}). */
  boolean exists(ContentRef ref, UUID id) {
    if (!ContentRef.TABLES.contains(ref.table())) {
      return false;
    }
    return jdbc.sql("SELECT count(*) FROM " + KE + ref.table() + " WHERE id = ?::uuid").param(id.toString()).query(Long.class).single() > 0;
  }

  /** True iff the exact version row exists (only block / fact node versions exist; Core throws for any other kind). */
  boolean versionExists(ContentRef ref, UUID id, String version) {
    return switch (ref.table()) {
      case "block" ->
          jdbc.sql("SELECT count(*) FROM " + KE + "block_version WHERE block_id = ?::uuid AND version = ?").params(id.toString(), version).query(Long.class).single()
              > 0;
      case "fact_node" ->
          jdbc.sql("SELECT count(*) FROM " + KE + "fact_node_version WHERE fact_node_id = ?::uuid AND version = ?")
                  .params(id.toString(), version)
                  .query(Long.class)
                  .single()
              > 0;
      default -> false;
    };
  }

  /** {@code block_version.created_by} of the exact version: empty when the version is absent, empty text when NULL. */
  Optional<String> blockVersionAuthor(UUID blockId, String version) {
    return jdbc.sql("SELECT coalesce(created_by::text, '') FROM " + KE + "block_version WHERE block_id = ?::uuid AND version = ?")
        .params(blockId.toString(), version)
        .query(String.class)
        .optional();
  }

  /** {@code block.latest_published_version} (empty when the block is absent or has none). */
  Optional<String> blockPointer(UUID blockId) {
    return jdbc.sql("SELECT latest_published_version FROM " + KE + "block WHERE id = ?::uuid")
        .param(blockId.toString())
        .query(String.class)
        .list()
        .stream()
        .filter(java.util.Objects::nonNull)
        .findFirst();
  }

  /** Every recorded {@code review_record} verdict of the content (Core {@code ReviewRepository.listForContent}). */
  List<ReviewGates.ReviewVerdict> verdicts(String contentRef) {
    return jdbc.sql("SELECT content_version, outcome FROM " + KE + "review_record WHERE content_ref = ?")
        .param(contentRef)
        .query((rs, n) -> new ReviewGates.ReviewVerdict(rs.getString("content_version"), rs.getString("outcome")))
        .list();
  }
}
