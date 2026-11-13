package dev.kpssos.platform.questionbank;

import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The Question Bank context is IMMUTABLY bound to one PostgreSQL schema (§M28 "one SCHEMA + one ROLE
 * per bounded context"), mirroring {@code KnowledgeEngineSchema}. It also names the closed V017 table
 * set and both roles' privilege matrices, so the startup guards, the repository and the tests all
 * read ONE definition instead of re-typing it.
 *
 * <p>The canonical name is a compile-time constant: {@value #CANONICAL}. A configuration property is
 * retained only for framework compatibility (Spring binds {@code
 * kpss.platform.questionbank.datasource.schema}); it is validated by EXACT EQUALITY to the canonical
 * name and any other value fails application startup.
 *
 * <p>Hand-off notes for W5-L / W5-M / W5-N (V017 is pinned; changing any of this needs a forward
 * migration):
 *
 * <ul>
 *   <li>the runtime role may only INSERT {@value #SECRET_TABLE} — it can neither SELECT it nor use
 *       {@code INSERT ... RETURNING} / {@code ON CONFLICT} on it. A reader of the answer key goes
 *       through the optional secure DataSource ({@code kpss_question_bank_secure}, decision T6);
 *   <li>{@code question} is the only mutable table, and only its {@code status} / {@code
 *       updated_at} columns: a publish is a compare-and-set on {@code status} plus the unique {@code
 *       (question_id, publish_sequence)} of {@code question_version};
 *   <li>{@code question_bank_role_grant} is an append-only GRANT / REVOKE log: the effective role is
 *       the action of the latest {@code recorded_at} for {@code (user_id, role)}. The runtime role
 *       may only READ it (as V016 does for the Knowledge Engine grants): no runtime path can grant
 *       an authoring role, itself included. A governance command that writes grants needs a
 *       dedicated writer role in a forward migration;
 *   <li>{@code question} carries {@code unit_owner_id} / {@code domain_owner_id} (both required for
 *       {@code AUTHORED}, both NULL or both set for {@code MIGRATION_BASELINE}). They are fixed at
 *       INSERT; an ownership transfer needs a GRANT-only forward migration (column UPDATE);
 *   <li>a version's {@code origin} must equal its question's {@code origin} (composite FK), so the
 *       baseline exemptions (no revision / publisher, empty {@code concept_ids}, T9) cannot be used
 *       for an authored question;
 *   <li>publishing is gapless by the database: sequence {@code n > 1} references sequence {@code n -
 *       1} of the same question through the generated {@code previous_publish_sequence} column. The
 *       database does NOT tie a published version to an approving review of its source revision —
 *       four-eyes-before-publish is W5-L's application invariant (and must be proven by its ITs);
 *   <li>{@code options} is checked by {@code question_bank.is_learner_option_list}: 2-11 objects
 *       with exactly {@code id} (lowercase UUID, unique) and {@code text} (non-empty); option
 *       positions are 0-based ({@link QuestionBankIdentity#optionId});
 *   <li>{@code legacy_item_map.disposition} is {@code QUESTION_VERSION} / {@code DUPLICATE} / {@code
 *       NOT_IMPORTED}; anything other than {@code QUESTION_VERSION} records a reason;
 *   <li>{@code question_draft_revision.body} holds the full draft (answer key included) and IS
 *       readable by the runtime role: it is the authoring plane. Delivery code must never read it
 *       (the ArchUnit rule bars {@code QuestionDraftRevision*} from {@code delivery}; W5-M extends
 *       the leak suite to any SQL path).
 * </ul>
 */
public final class QuestionBankSchema {

  /** The one canonical Question Bank schema (V017 {@code CREATE SCHEMA question_bank}). */
  public static final String CANONICAL = "question_bank";

  /** The answer-key table: INSERT-only for the runtime role, SELECT-only for the secure reader (T6). */
  public static final String SECRET_TABLE = "question_version_secret";

  /** The only table the runtime role may UPDATE at table level (relay marks). */
  public static final String RUNTIME_TABLE_UPDATABLE = "platform_outbox";

  /** Every V017 table, in declaration order. */
  public static final List<String> TABLES =
      List.of(
          "question",
          "question_draft_revision",
          "question_review",
          "question_version",
          SECRET_TABLE,
          "question_exam_mapping",
          "question_bank_role_grant",
          "legacy_item_map",
          "platform_outbox");

  /** Version, history and evidence tables guarded by {@code question_bank.reject_mutation()} (V017 §4). */
  public static final List<String> APPEND_ONLY_TABLES =
      List.of(
          "question_draft_revision",
          "question_review",
          "question_version",
          SECRET_TABLE,
          "question_exam_mapping",
          "question_bank_role_grant",
          "legacy_item_map");

  /** Tables the runtime role may SELECT but never INSERT (the authoring role log). */
  public static final Set<String> RUNTIME_READ_ONLY = Set.of("question_bank_role_grant");

  /** Column-scoped UPDATE grants of the runtime role — exactly the status compare-and-set columns. */
  public static final Map<String, List<String>> RUNTIME_COLUMN_UPDATES = runtimeColumnUpdates();

  private QuestionBankSchema() {}

  private static Map<String, List<String>> runtimeColumnUpdates() {
    Map<String, List<String>> m = new LinkedHashMap<>();
    m.put("question", List.of("status", "updated_at"));
    return Collections.unmodifiableMap(m);
  }

  /** True iff {@code table} is one of the closed V017 tables (the only names SQL may be built from). */
  public static boolean isKnownTable(String table) {
    return table != null && TABLES.contains(table);
  }

  public static String requireCanonical(String configured) {
    if (configured == null || configured.equals(CANONICAL)) {
      return CANONICAL;
    }
    throw new PlatformConfigurationException(
        "the Question Bank context is bound to the '"
            + CANONICAL
            + "' schema and that binding may not be changed by configuration. Unset"
            + " kpss.platform.questionbank.datasource.schema (env"
            + " KPSS_PLATFORM_QUESTIONBANK_DATASOURCE_SCHEMA) or set it to exactly '"
            + CANONICAL
            + "'.");
  }
}
