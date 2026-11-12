package dev.kpssos.platform.knowledgeengine;

import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The Knowledge Engine context is IMMUTABLY bound to one PostgreSQL schema (§M28 "one SCHEMA + one
 * ROLE per bounded context"), mirroring {@code PreparationSchema}. It also names the closed V016
 * table set and the runtime privilege matrix, so the startup guard, the repository and the tests
 * all read ONE definition instead of re-typing it.
 *
 * <p>The canonical name is a compile-time constant: {@value #CANONICAL}. A configuration property
 * is retained only for framework compatibility (Spring binds {@code
 * kpss.platform.knowledgeengine.datasource.schema}); it is validated by EXACT EQUALITY to the
 * canonical name and any other value fails application startup.
 */
public final class KnowledgeEngineSchema {

  /** The one canonical Knowledge Engine schema (V016 {@code CREATE SCHEMA knowledge_engine}). */
  public static final String CANONICAL = "knowledge_engine";

  /** The 31 Core authoring tables mirrored with the same primary keys (V016 §1). */
  public static final List<String> MIRROR_TABLES =
      List.of(
          "concept",
          "concept_alias",
          "concept_lifecycle_event",
          "concept_redirect",
          "glossary_entry",
          "learning_objective",
          "fact_node",
          "fact_node_version",
          "block",
          "block_version",
          "block_learning_objective",
          "block_concept",
          "block_fact_ref",
          "page",
          "page_learning_objective",
          "page_block",
          "quiz_assessment",
          "derived_source",
          "edge",
          "validation_rule",
          "validation_result",
          "review_record",
          "rfc",
          "adr",
          "exception_record",
          "override_record",
          "audit_log",
          "governance_event",
          "stale_dependency_queue",
          "duplicate_check",
          "content_health_metric");

  /**
   * The Spring-owned tables (V016 §2).
   *
   * <p>Hand-off constraints for W5-F / W5-H (V016 is pinned; changing either needs a forward
   * migration):
   *
   * <ul>
   *   <li>{@code legacy_ke_artifact_map} is keyed by {@code legacy_ref} alone and is append-only. A
   *       ref therefore gets exactly ONE row for its lifetime: never record an {@code UNPUBLISHED}
   *       row under a ref that can later be published (e.g. {@code block:<id>@<semver>} of a draft),
   *       and remember that semver-less concept / page refs collide on re-publication. If W5-F needs
   *       either, plan a forward migration (PK on {@code (legacy_ref, disposition)} or a sequence
   *       column) instead of working around the PK.
   *   <li>{@code knowledge_engine_role_grant} is append-only with no revocation marker, and the
   *       runtime role may only read it. The convention is snapshot-per-{@code recorded_at}: a user's
   *       effective roles are exactly the rows of that user's latest {@code recorded_at} (an empty
   *       role set needs a forward migration that adds a revoked / empty marker). A W5-H shadow
   *       consumer running as the runtime role cannot mirror role changes until a forward migration
   *       grants it INSERT.
   * </ul>
   */
  public static final List<String> OWN_TABLES =
      List.of("content_version", "legacy_ke_artifact_map", "knowledge_engine_role_grant", "backfill_checkpoint", "platform_outbox");

  /** Version, history and evidence tables guarded by {@code knowledge_engine.reject_mutation()} (V016 §3). */
  public static final List<String> APPEND_ONLY_TABLES =
      List.of(
          "fact_node_version",
          "block_version",
          "concept_lifecycle_event",
          "review_record",
          "validation_result",
          "audit_log",
          "governance_event",
          "adr",
          "exception_record",
          "override_record",
          "content_version",
          "legacy_ke_artifact_map",
          "knowledge_engine_role_grant");

  /**
   * Column-scoped UPDATE grants of the runtime role — exactly the columns a Core write path updates
   * (brief C7 scan of {@code src/repositories/knowledge-engine/drizzle/*.ts}).
   */
  public static final Map<String, List<String>> RUNTIME_COLUMN_UPDATES = runtimeColumnUpdates();

  /** Tables the runtime role may DELETE from (concept merge collisions, the stale queue). */
  public static final Set<String> RUNTIME_DELETABLE = Set.of("block_concept", "edge", "stale_dependency_queue");

  /** Own tables the runtime role may only read (they are written by the backfill role). */
  public static final Set<String> RUNTIME_READ_ONLY = Set.of("knowledge_engine_role_grant", "backfill_checkpoint");

  /** The only table the runtime role may UPDATE at table level (relay marks). */
  public static final String RUNTIME_TABLE_UPDATABLE = "platform_outbox";

  private KnowledgeEngineSchema() {}

  private static Map<String, List<String>> runtimeColumnUpdates() {
    Map<String, List<String>> m = new LinkedHashMap<>();
    m.put("concept", List.of("canonical_name", "lifecycle_status", "unit_owner_id", "domain_owner_id", "updated_at"));
    m.put("concept_redirect", List.of("to_concept_id"));
    m.put("fact_node", List.of("concept_id", "latest_published_version", "unit_owner_id", "domain_owner_id", "updated_at"));
    m.put("block", List.of("status", "latest_published_version", "unit_owner_id", "domain_owner_id", "updated_at"));
    m.put("block_concept", List.of("concept_id"));
    m.put("edge", List.of("from_id", "to_id"));
    m.put("glossary_entry", List.of("concept_ref"));
    m.put("learning_objective", List.of("concept_id", "unit_owner_id", "domain_owner_id", "updated_at"));
    m.put("page", List.of("status", "unit_owner_id", "domain_owner_id", "updated_at"));
    m.put("rfc", List.of("stage"));
    return java.util.Collections.unmodifiableMap(m);
  }

  /** Every V016 table, mirror first. */
  public static List<String> allTables() {
    return java.util.stream.Stream.concat(MIRROR_TABLES.stream(), OWN_TABLES.stream()).toList();
  }

  /** True iff {@code table} is one of the closed V016 tables (the only names SQL may be built from). */
  public static boolean isKnownTable(String table) {
    return table != null && (MIRROR_TABLES.contains(table) || OWN_TABLES.contains(table));
  }

  public static String requireCanonical(String configured) {
    if (configured == null || configured.equals(CANONICAL)) {
      return CANONICAL;
    }
    throw new PlatformConfigurationException(
        "the Knowledge Engine context is bound to the '"
            + CANONICAL
            + "' schema and that binding may not be changed by configuration. Unset"
            + " kpss.platform.knowledgeengine.datasource.schema (env"
            + " KPSS_PLATFORM_KNOWLEDGEENGINE_DATASOURCE_SCHEMA) or set it to exactly '"
            + CANONICAL
            + "'.");
  }
}
