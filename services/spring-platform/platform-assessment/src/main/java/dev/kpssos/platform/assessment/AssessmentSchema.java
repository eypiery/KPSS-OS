package dev.kpssos.platform.assessment;

import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The Assessment context is IMMUTABLY bound to one PostgreSQL schema (§M28 "one SCHEMA + one ROLE per bounded
 * context"), mirroring {@code LearningSchema}. It also names the closed V021 table set and the three roles' exact
 * privilege matrices (table level and column level), so the startup guards, the stores and the tests all read ONE
 * definition instead of re-typing it (WAVE9_EXECUTION_BRIEF §2 T2 / T3).
 *
 * <p>The canonical name is a compile-time constant: {@value #CANONICAL}. A configuration property is retained only for
 * framework compatibility ({@code kpss.platform.assessment.<pool>.schema}); it is validated by EXACT EQUALITY to the
 * canonical name and any other value fails application startup.
 *
 * <p>Database-enforced invariants (V021 §6; SQLSTATEs the stores map):
 *
 * <ul>
 *   <li>{@value #SQLSTATE_IMMUTABLE} — an UPDATE / DELETE / TRUNCATE of an immutable table ({@link #IMMUTABLE_TABLES}),
 *       a DELETE of an attempt, or a change of an attempt column other than {@code status} / {@code submitted_at};
 *   <li>{@value #SQLSTATE_ATTEMPT_CLOSED} — an answer write (insert, re-answer, delete) once the attempt is {@code
 *       SUBMITTED}, or any change to a {@code SUBMITTED} attempt;
 *   <li>{@value #SQLSTATE_ATTEMPT_RESULT_IMMUTABLE} — an UPDATE / DELETE of a {@code SPRING_ATTEMPT} result or of its
 *       sections (for every role, the backfill role included);
 *   <li>{@value #SQLSTATE_TOPIC_BASELINE_ONLY} — a topic row on a result that is not {@code MIGRATION_BASELINE}.
 * </ul>
 */
public final class AssessmentSchema {

  /** The one canonical Assessment schema (V021 {@code CREATE SCHEMA assessment}). */
  public static final String CANONICAL = "assessment";

  /** The runtime role: pinning consumer, attempt engine, results reads, outbox writes. */
  public static final String RUNTIME_ROLE = "kpss_assessment_app";

  /** The grader role: submit-time reads of {@code grading_key}, nothing else. */
  public static final String GRADER_ROLE = "kpss_assessment_grader";

  /** The backfill role: per-user set-replace of {@code MIGRATION_BASELINE} results and the backfill state. */
  public static final String BACKFILL_ROLE = "kpss_assessment_backfill";

  public static final String SQLSTATE_IMMUTABLE = "AS000";
  public static final String SQLSTATE_ATTEMPT_CLOSED = "AS001";
  public static final String SQLSTATE_ATTEMPT_RESULT_IMMUTABLE = "AS002";
  public static final String SQLSTATE_TOPIC_BASELINE_ONLY = "AS003";

  /** The table no runtime query may read: the grading need of every pinned question (T3). */
  public static final String GRADING_KEY_TABLE = "grading_key";

  /** Every V021 table, in declaration order. */
  public static final List<String> TABLES =
      List.of(
          "pinned_question",
          "grading_key",
          "pin_cursor",
          "pin_incident",
          "attempt",
          "attempt_question",
          "attempt_answer",
          "assessment_result",
          "result_section",
          "result_topic",
          "backfill_checkpoint",
          "backfill_user_watermark",
          "platform_outbox");

  /** Tables whose rows are never updated or deleted, by any role (V021 {@code assessment_reject_mutation()}). */
  public static final List<String> IMMUTABLE_TABLES = List.of("pinned_question", "grading_key", "pin_incident", "attempt_question");

  /** Tables that refuse TRUNCATE even for the schema owner. */
  public static final List<String> NO_TRUNCATE_TABLES =
      List.of(
          "pinned_question",
          "grading_key",
          "pin_incident",
          "attempt",
          "attempt_question",
          "attempt_answer",
          "assessment_result",
          "result_section",
          "result_topic");

  /** The tables the runtime role may read and append to. */
  public static final List<String> RUNTIME_READ_INSERT_TABLES =
      List.of(
          "pinned_question",
          "attempt",
          "attempt_question",
          "attempt_answer",
          "assessment_result",
          "result_section",
          "result_topic",
          "pin_incident",
          "platform_outbox");

  /** The tables the backfill role owns the data of (SELECT + INSERT + UPDATE + DELETE). */
  public static final List<String> BACKFILL_TABLES =
      List.of("assessment_result", "result_section", "result_topic", "backfill_checkpoint", "backfill_user_watermark");

  /** Table-level privileges of the runtime role, per V021 table (anything absent is never granted). */
  public static final Map<String, Set<String>> RUNTIME_PRIVILEGES = runtimePrivileges();

  /**
   * The runtime role's column-scoped UPDATE grants (and the only UPDATE it holds besides the table-level one on {@code
   * pin_cursor}): the submit transition, the re-answer upsert and the outbox delivery marks.
   */
  public static final Map<String, List<String>> RUNTIME_COLUMN_UPDATES = runtimeColumnUpdates();

  /** Table-level privileges of the grader role: SELECT on {@value #GRADING_KEY_TABLE}, nothing else. */
  public static final Map<String, Set<String>> GRADER_PRIVILEGES = graderPrivileges();

  /** Table-level privileges of the backfill role. */
  public static final Map<String, Set<String>> BACKFILL_PRIVILEGES = backfillPrivileges();

  private AssessmentSchema() {}

  private static Map<String, Set<String>> runtimePrivileges() {
    Map<String, Set<String>> m = new LinkedHashMap<>();
    for (String table : TABLES) {
      if (RUNTIME_READ_INSERT_TABLES.contains(table)) {
        m.put(table, Set.of("SELECT", "INSERT"));
      } else if (table.equals(GRADING_KEY_TABLE)) {
        m.put(table, Set.of("INSERT"));
      } else if (table.equals("pin_cursor")) {
        m.put(table, Set.of("SELECT", "INSERT", "UPDATE"));
      } else {
        m.put(table, Set.of());
      }
    }
    return Collections.unmodifiableMap(m);
  }

  private static Map<String, List<String>> runtimeColumnUpdates() {
    Map<String, List<String>> m = new LinkedHashMap<>();
    m.put("attempt", List.of("status", "submitted_at"));
    m.put("attempt_answer", List.of("selected_option_id", "answered_at"));
    m.put("platform_outbox", List.of("processed_at", "attempt_count", "last_error"));
    return Collections.unmodifiableMap(m);
  }

  private static Map<String, Set<String>> graderPrivileges() {
    Map<String, Set<String>> m = new LinkedHashMap<>();
    for (String table : TABLES) {
      m.put(table, table.equals(GRADING_KEY_TABLE) ? Set.of("SELECT") : Set.of());
    }
    return Collections.unmodifiableMap(m);
  }

  private static Map<String, Set<String>> backfillPrivileges() {
    Map<String, Set<String>> m = new LinkedHashMap<>();
    for (String table : TABLES) {
      m.put(table, BACKFILL_TABLES.contains(table) ? Set.of("SELECT", "INSERT", "UPDATE", "DELETE") : Set.of());
    }
    return Collections.unmodifiableMap(m);
  }

  /** True iff {@code table} is one of the closed V021 tables (the only names SQL may be built from). */
  public static boolean isKnownTable(String table) {
    return table != null && TABLES.contains(table);
  }

  public static String requireCanonical(String configured) {
    if (configured == null || configured.equals(CANONICAL)) {
      return CANONICAL;
    }
    throw new PlatformConfigurationException(
        "the Assessment context is bound to the '"
            + CANONICAL
            + "' schema and that binding may not be changed by configuration. Unset"
            + " kpss.platform.assessment.<datasource>.schema or set it to exactly '"
            + CANONICAL
            + "'.");
  }
}
