package dev.kpssos.platform.questionbank.baseline;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import dev.kpssos.platform.questionbank.application.QuestionVersionPublishedEvents;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import dev.kpssos.platform.questionbank.domain.QuestionOrigin;
import dev.kpssos.platform.questionbank.domain.QuestionStatus;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The W5-N baseline import (owner decision D2, WAVE5_EXECUTION_BRIEF §4 "W5-N"): one revision of the {@code
 * @kpss/study-content} pool becomes {@code MIGRATION_BASELINE} QuestionVersions plus a complete {@code legacy_item_map}
 * for that revision, over the context's OWN runtime DataSource ({@code kpss_question_bank_app}, {@code search_path}
 * pinned to {@code question_bank}) in ONE local transaction — all or nothing.
 *
 * <p>Per pool item (mapping: {@link BaselineQuestionMapper}): a {@code question} header (status {@code published}, origin
 * {@code MIGRATION_BASELINE}, no author / owners), its sequence-1 {@code question_version} (learner-safe plane), the
 * {@code question_version_secret} row (answer key + the explanation as post-answer feedback; INSERT ONLY — decision T6:
 * the runtime role can never read it back), the {@code question_bank.question_version.published} v1 event in the context
 * outbox (deterministic event id, causation {@code null}: a baseline run is a root fact), and a map row. Every
 * non-pool challenge gets a {@code NOT_IMPORTED} row with the exporter's reason.
 *
 * <p>Invariants:
 *
 * <ul>
 *   <li><b>Idempotent</b>: a re-run of an imported revision recomputes the map and, when it is identical, writes nothing
 *       ({@link BaselineImportResult#alreadyImported()}); a different map for the same revision is refused.
 *   <li><b>Append-only across revisions</b>: an item already imported at an earlier revision (same legacy id) is never
 *       re-minted — its new map row points at the existing version when the learner content (the content hash) is
 *       unchanged, or is {@code NOT_IMPORTED} with the reason when it changed (a {@code MIGRATION_BASELINE} question is
 *       always publish sequence 1 and is never authored). The post-answer explanation lives in the secret table the
 *       runtime role cannot read, so an explanation-only edit is not detected here; answer changes always are (they
 *       move the correct text within the shuffled option list).
 *   <li><b>Serialized</b>: a transaction-scoped advisory lock makes concurrent imports run one after the other.
 *   <li><b>Fail closed</b>: a pool item that breaks a Question Bank rule, or an id collision with a non-baseline row,
 *       aborts the whole run ({@link BaselineImportException}).
 * </ul>
 *
 * <p>A plain class: not wired into {@code QuestionBankModule} by this slice (W5-W / the H window registers it). The
 * {@code outbox} must write through the SAME DataSource so the events join the import transaction.
 */
public final class BaselineQuestionImporter {

  /** {@code legacy_item_map.legacy_source} of every row this importer writes. */
  public static final String LEGACY_SOURCE = StudyContentPool.SOURCE;

  /** Fixed key of the transaction-scoped advisory lock that serializes baseline imports ("qbbl-w5n" in ASCII). */
  static final long ADVISORY_LOCK_KEY = 0x7162626c2d77356eL;

  private static final String EVENT_ID_PATH = QuestionBankIdentity.NAMESPACE + ":baseline-published-event:";

  private final JdbcClient jdbc;
  private final OutboxStore outbox;
  private final TransactionTemplate tx;
  private final Clock clock;
  private final ObjectMapper objectMapper = new ObjectMapper();

  /**
   * @param runtimeDataSource the Question Bank runtime pool ({@code kpss_question_bank_app})
   * @param outbox an {@link OutboxStore} over the SAME DataSource (the context's {@code platform_outbox})
   */
  public BaselineQuestionImporter(DataSource runtimeDataSource, OutboxStore outbox, Clock clock) {
    Objects.requireNonNull(runtimeDataSource, "runtimeDataSource");
    this.jdbc = JdbcClient.create(runtimeDataSource);
    this.outbox = Objects.requireNonNull(outbox, "outbox");
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(runtimeDataSource));
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  /** Imports the pool the source loads. */
  public BaselineImportResult importFrom(StudyContentPoolSource source) {
    return importPool(Objects.requireNonNull(source, "source").load());
  }

  /** Imports one pool revision (see the class comment). */
  public BaselineImportResult importPool(StudyContentPool pool) {
    Objects.requireNonNull(pool, "pool");
    Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    return tx.execute(status -> run(pool, now));
  }

  /** The stored map of {@code revision}, in legacy-id order. */
  public List<LegacyItemMapRow> mapRows(String revision) {
    Objects.requireNonNull(revision, "revision");
    return jdbc.sql(
            "SELECT legacy_item_id, disposition, question_id::text, question_version_id::text, reason FROM question_bank.legacy_item_map"
                + " WHERE legacy_source = ? AND source_revision = ? ORDER BY legacy_item_id COLLATE \"C\"")
        .params(LEGACY_SOURCE, revision)
        .query(
            (rs, n) ->
                new LegacyItemMapRow(
                    rs.getString(1),
                    LegacyItemDisposition.valueOf(rs.getString(2)),
                    uuidOrNull(rs.getString(3)),
                    uuidOrNull(rs.getString(4)),
                    rs.getString(5)))
        .list();
  }

  // -------------------------------------------------------------------------------------------

  private BaselineImportResult run(StudyContentPool pool, Instant now) {
    jdbc.sql("SELECT pg_advisory_xact_lock(?)").param(ADVISORY_LOCK_KEY).query((rs, n) -> 1).single();

    List<LegacyItemMapRow> rows = new ArrayList<>();
    List<PublishedQuestionVersion> toInsert = new ArrayList<>();
    Map<String, LegacyItemMapRow> decided = new HashMap<>();
    for (BaselineQuestionMapper.PlannedItem planned : BaselineQuestionMapper.plan(pool)) {
      LegacyItemMapRow row;
      if (planned.duplicateOf() != null) {
        LegacyItemMapRow target = decided.get(planned.duplicateOf());
        row =
            target.disposition() == LegacyItemDisposition.NOT_IMPORTED
                ? new LegacyItemMapRow(
                    planned.item().legacyId(),
                    LegacyItemDisposition.NOT_IMPORTED,
                    null,
                    null,
                    "same stem and answer as " + planned.duplicateOf() + ", which has no QuestionVersion at this revision")
                : new LegacyItemMapRow(
                    planned.item().legacyId(),
                    LegacyItemDisposition.DUPLICATE,
                    target.questionId(),
                    target.questionVersionId(),
                    "same stem and answer as " + planned.duplicateOf() + "; mapped to its QuestionVersion");
      } else {
        PublishedQuestionVersion v = BaselineQuestionMapper.mint(planned.item(), now);
        String sharedStem =
            planned.sharedStemWith().isEmpty()
                ? null
                : "stem shared with " + String.join(", ", planned.sharedStemWith()) + " (different answer); imported as its own question";
        Optional<StoredVersion> stored = storedSequenceOne(v.questionId());
        if (stored.isPresent()) {
          StoredVersion s = stored.get();
          if (s.origin() != QuestionOrigin.MIGRATION_BASELINE || !s.id().equals(v.questionVersionId())) {
            throw new BaselineImportException("question " + v.questionId() + " of pool item " + planned.item().legacyId() + " is not its baseline question");
          }
          row =
              s.contentHash().equals(v.contentHash())
                  ? new LegacyItemMapRow(planned.item().legacyId(), LegacyItemDisposition.QUESTION_VERSION, v.questionId(), s.id(), sharedStem)
                  : new LegacyItemMapRow(
                      planned.item().legacyId(),
                      LegacyItemDisposition.NOT_IMPORTED,
                      null,
                      null,
                      "learner content differs from the QuestionVersion imported at an earlier revision; a MIGRATION_BASELINE"
                          + " question is only ever publish sequence 1 and is never re-authored, so no version is minted");
        } else {
          if (questionExists(v.questionId())) {
            throw new BaselineImportException("question " + v.questionId() + " of pool item " + planned.item().legacyId() + " exists without a version");
          }
          toInsert.add(v);
          row = new LegacyItemMapRow(planned.item().legacyId(), LegacyItemDisposition.QUESTION_VERSION, v.questionId(), v.questionVersionId(), sharedStem);
        }
      }
      decided.put(row.legacyItemId(), row);
      rows.add(row);
    }
    List<StudyContentPool.NonPoolChallenge> nonPool = new ArrayList<>(pool.nonPoolChallenges());
    nonPool.sort((a, b) -> a.legacyId().compareTo(b.legacyId()));
    for (StudyContentPool.NonPoolChallenge c : nonPool) {
      rows.add(new LegacyItemMapRow(c.legacyId(), LegacyItemDisposition.NOT_IMPORTED, null, null, c.reason()));
    }

    Map<QuestionSubject, Integer> insertedBySubject = StudyContentPool.zeroCounts();
    List<LegacyItemMapRow> existing = mapRows(pool.revision());
    if (!existing.isEmpty()) {
      if (!byLegacyId(existing).equals(byLegacyId(rows))) {
        throw new BaselineImportException("revision " + pool.revision() + " is already imported with a different legacy item map");
      }
      return new BaselineImportResult(LEGACY_SOURCE, pool.revision(), true, 0, insertedBySubject, rows);
    }

    String correlationId = correlationId(pool.revision());
    for (PublishedQuestionVersion v : toInsert) {
      insertQuestion(v, now);
      insertVersion(v);
      insertSecret(v, now);
      outbox.append(QuestionVersionPublishedEvents.envelope(v, eventId(v.questionVersionId()), correlationId));
      insertedBySubject.merge(v.subject(), 1, Integer::sum);
    }
    for (LegacyItemMapRow row : rows) insertMapRow(pool.revision(), row, now);
    return new BaselineImportResult(LEGACY_SOURCE, pool.revision(), false, toInsert.size(), insertedBySubject, rows);
  }

  private record StoredVersion(UUID id, QuestionOrigin origin, String contentHash) {}

  private Optional<StoredVersion> storedSequenceOne(UUID questionId) {
    return jdbc.sql("SELECT id::text, origin, content_hash FROM question_bank.question_version WHERE question_id = ?::uuid AND publish_sequence = 1")
        .param(questionId.toString())
        .query((rs, n) -> new StoredVersion(UUID.fromString(rs.getString(1)), QuestionOrigin.valueOf(rs.getString(2)), rs.getString(3)))
        .optional();
  }

  private boolean questionExists(UUID questionId) {
    return jdbc.sql("SELECT EXISTS (SELECT 1 FROM question_bank.question WHERE id = ?::uuid)").param(questionId.toString()).query(Boolean.class).single();
  }

  private void insertQuestion(PublishedQuestionVersion v, Instant at) {
    jdbc.sql(
            "INSERT INTO question_bank.question (id, subject, status, origin, created_by, unit_owner_id, domain_owner_id, created_at,"
                + " updated_at) VALUES (?::uuid, ?, ?, ?, NULL, NULL, NULL, ?, ?)")
        .params(v.questionId().toString(), v.subject().wire(), QuestionStatus.PUBLISHED.wire(), QuestionOrigin.MIGRATION_BASELINE.wire(), utc(at), utc(at))
        .update();
  }

  /** The learner-safe row (V017 provenance: sequence 1, no source revision, no publisher, empty concept list — T9). */
  private void insertVersion(PublishedQuestionVersion v) {
    jdbc.sql(
            "INSERT INTO question_bank.question_version (id, question_id, publish_sequence, origin, source_revision, stem, options,"
                + " difficulty, concept_ids, rationale_release_policy, released_rationale, content_hash, published_at, published_by)"
                + " VALUES (?::uuid, ?::uuid, ?, ?, NULL, ?, ?::jsonb, ?, ?::uuid[], ?, ?, ?, ?, NULL)")
        .params(
            v.questionVersionId().toString(),
            v.questionId().toString(),
            v.publishSequence(),
            v.origin().wire(),
            v.stem(),
            json(v.optionsJson()),
            v.difficulty() == null ? null : v.difficulty().wire(),
            v.conceptIds().stream().map(UUID::toString).collect(Collectors.joining(",", "{", "}")),
            v.rationaleReleasePolicy().wire(),
            v.releasedRationale(),
            v.contentHash(),
            utc(v.publishedAt()))
        .update();
  }

  /** The answer-key row — INSERT ONLY: the runtime role can never read it back (T6). */
  private void insertSecret(PublishedQuestionVersion v, Instant at) {
    jdbc.sql(
            "INSERT INTO question_bank.question_version_secret (question_version_id, answer_key, rubric, unreleased_rationale, created_at)"
                + " VALUES (?::uuid, ?::jsonb, ?::jsonb, ?, ?)")
        .params(v.questionVersionId().toString(), json(v.answerKey()), v.rubric() == null ? null : json(v.rubric()), v.unreleasedRationale(), utc(at))
        .update();
  }

  private void insertMapRow(String revision, LegacyItemMapRow row, Instant at) {
    jdbc.sql(
            "INSERT INTO question_bank.legacy_item_map (legacy_source, legacy_item_id, source_revision, disposition, question_id,"
                + " question_version_id, reason, recorded_at) VALUES (?, ?, ?, ?, ?::uuid, ?::uuid, ?, ?)")
        .params(
            LEGACY_SOURCE,
            row.legacyItemId(),
            revision,
            row.disposition().name(),
            row.questionId() == null ? null : row.questionId().toString(),
            row.questionVersionId() == null ? null : row.questionVersionId().toString(),
            row.reason(),
            utc(at))
        .update();
  }

  /** The deterministic outbox event id of a baseline version's publication. */
  static UUID eventId(UUID questionVersionId) {
    return UUID.nameUUIDFromBytes((EVENT_ID_PATH + questionVersionId).getBytes(StandardCharsets.UTF_8));
  }

  /** A strict LineageId ({@code [A-Za-z0-9_-]{1,64}}) naming the revision. */
  static String correlationId(String revision) {
    String id = "w5n-baseline-" + revision.replace('.', '_');
    return id.length() <= 64 ? id : id.substring(0, 64);
  }

  private static Map<String, LegacyItemMapRow> byLegacyId(List<LegacyItemMapRow> rows) {
    Map<String, LegacyItemMapRow> map = new LinkedHashMap<>();
    for (LegacyItemMapRow r : rows) map.put(r.legacyItemId(), r);
    return map;
  }

  private static UUID uuidOrNull(String text) {
    return text == null ? null : UUID.fromString(text);
  }

  private static OffsetDateTime utc(Instant at) {
    return OffsetDateTime.ofInstant(at, ZoneOffset.UTC);
  }

  private String json(Object value) {
    try {
      return objectMapper.writeValueAsString(value);
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("question bank JSON serialization failed", e);
    }
  }
}
