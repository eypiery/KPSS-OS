package dev.kpssos.platform.assessment.pinning;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * {@link PinningLedger} over the Assessment RUNTIME pool (role {@code kpss_assessment_app}, {@code search_path} pinned to
 * schema {@code assessment}; WAVE9_EXECUTION_BRIEF §2.1 T2 / T3 / T5). It uses only what T3 grants that role:
 *
 * <ul>
 *   <li>{@code pin_cursor}: SELECT / INSERT / UPDATE (the position is advanced by an optimistic UPDATE);
 *   <li>{@code pinned_question}: SELECT / INSERT ({@code ON CONFLICT DO NOTHING}, which needs no UPDATE grant and fires
 *       no update trigger);
 *   <li>{@code grading_key}: INSERT only — this class never reads it (the role has no readable column there);
 *   <li>{@code pin_incident}: INSERT only.
 * </ul>
 *
 * Dedupe is by {@code question_version_id}, never by event id (WAVE6 C25).
 */
public final class JdbcPinningLedger implements PinningLedger {

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;
  private final Clock clock;

  public JdbcPinningLedger(DataSource assessmentRuntimeDataSource, Clock clock) {
    Objects.requireNonNull(assessmentRuntimeDataSource, "assessmentRuntimeDataSource");
    this.jdbc = JdbcClient.create(assessmentRuntimeDataSource);
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(assessmentRuntimeDataSource));
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  private OffsetDateTime now() {
    return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
  }

  @Override
  public long cursor(String consumerKey) {
    Objects.requireNonNull(consumerKey, "consumerKey");
    jdbc.sql(
            "INSERT INTO pin_cursor (consumer_key, last_backbone_sequence, updated_at) VALUES (?, 0, ?)"
                + " ON CONFLICT (consumer_key) DO NOTHING")
        .params(consumerKey, now())
        .update();
    return jdbc.sql("SELECT last_backbone_sequence FROM pin_cursor WHERE consumer_key = ?")
        .param(consumerKey)
        .query(Long.class)
        .single();
  }

  @Override
  public Optional<String> pinnedContentHash(UUID questionVersionId) {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    return jdbc.sql("SELECT content_hash FROM pinned_question WHERE question_version_id = ?::uuid")
        .param(questionVersionId.toString())
        .query(String.class)
        .optional();
  }

  @Override
  public PinWrite pin(PinnableQuestion q, CursorAdvance advance) {
    Objects.requireNonNull(q, "question");
    return tx.execute(
        status -> {
          OffsetDateTime at = now();
          int inserted =
              jdbc.sql(
                      "INSERT INTO pinned_question"
                          + " (question_version_id, question_id, publish_sequence, content_hash, subject, snapshot, pinned_at)"
                          + " VALUES (?::uuid, ?::uuid, ?, ?, ?, ?::jsonb, ?)"
                          + " ON CONFLICT (question_version_id) DO NOTHING")
                  .params(
                      q.questionVersionId().toString(),
                      q.questionId().toString(),
                      q.publishSequence(),
                      q.contentHash(),
                      q.subject(),
                      q.snapshotJson(),
                      at)
                  .update();
          if (inserted == 1) {
            jdbc.sql(
                    "INSERT INTO grading_key (question_version_id, content_hash, correct_option_id, pinned_at)"
                        + " VALUES (?::uuid, ?, ?::uuid, ?)")
                .params(q.questionVersionId().toString(), q.contentHash(), q.correctOptionId().toString(), at)
                .update();
            if (advance != null) {
              doAdvance(advance, at);
            }
            return PinWrite.PINNED;
          }
          // already pinned by a concurrent writer: nothing written, the cursor NOT moved (the caller checks the hash)
          return PinWrite.ALREADY_PINNED;
        });
  }

  @Override
  public void advance(CursorAdvance advance) {
    Objects.requireNonNull(advance, "advance");
    tx.executeWithoutResult(status -> doAdvance(advance, now()));
  }

  private void doAdvance(CursorAdvance advance, OffsetDateTime at) {
    int moved =
        jdbc.sql(
                "UPDATE pin_cursor SET last_backbone_sequence = ?, updated_at = ?"
                    + " WHERE consumer_key = ? AND last_backbone_sequence = ?")
            .params(advance.to(), at, advance.consumerKey(), advance.from())
            .update();
    if (moved != 1) {
      throw new PinningCursorConflictException(advance.consumerKey(), advance.from());
    }
  }

  @Override
  public void raiseIncident(PinIncident incident) {
    Objects.requireNonNull(incident, "incident");
    tx.executeWithoutResult(
        status ->
            jdbc.sql(
                    "INSERT INTO pin_incident (id, question_version_id, event_id, code, detail, raised_at)"
                        + " VALUES (?::uuid, ?::uuid, ?::uuid, ?, ?, ?)")
                .params(
                    incident.id().toString(),
                    incident.questionVersionId() == null ? null : incident.questionVersionId().toString(),
                    incident.eventId(),
                    incident.code().name(),
                    incident.detail(),
                    OffsetDateTime.ofInstant(incident.raisedAt(), ZoneOffset.UTC))
                .update());
  }
}
