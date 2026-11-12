package dev.kpssos.platform.knowledgeengine;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Test-only provisioning of a disposable Knowledge Engine datastore on the shared real PostgreSQL 17
 * container: a fresh database, a dedicated migration-owner role, the context's two non-privileged
 * roles (runtime {@value #RUNTIME_ROLE} and import-only {@value #BACKFILL_ROLE}) and the REAL
 * committed migrations ({@code classpath:db/migration}, V001 -> head). Mirrors {@code
 * PreparationProvisioning}.
 */
public final class KnowledgeEngineProvisioning implements AutoCloseable {

  public static final String RUNTIME_ROLE = "kpss_knowledge_engine_app";
  public static final String BACKFILL_ROLE = "kpss_knowledge_engine_backfill";
  public static final String SCHEMA = KnowledgeEngineSchema.CANONICAL;
  public static final String RUNTIME_PW = "syn_knowledge_engine_rt_pw"; // synthetic — never a real secret
  public static final String BACKFILL_PW = "syn_knowledge_engine_bf_pw"; // synthetic — never a real secret

  public final String database;
  public final String adminUrl;
  public final String ownerRole;
  public final String ownerPw;
  public final HikariDataSource ownerDataSource;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  private KnowledgeEngineProvisioning(boolean withContextRoles) {
    String suffix = Long.toHexString(System.nanoTime());
    this.database = "ke_" + suffix;
    this.ownerRole = "ke_owner_" + suffix;
    this.ownerPw = "syn_ke_owner_" + suffix;

    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE);
    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + BACKFILL_ROLE);
    PostgresSupport.execAdmin("CREATE ROLE " + ownerRole + " LOGIN PASSWORD '" + ownerPw + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + ownerRole));
    if (withContextRoles) {
      PostgresSupport.execAdmin("CREATE ROLE " + RUNTIME_ROLE + " LOGIN PASSWORD '" + RUNTIME_PW + "'");
      cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE));
      PostgresSupport.execAdmin("CREATE ROLE " + BACKFILL_ROLE + " LOGIN PASSWORD '" + BACKFILL_PW + "'");
      cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + BACKFILL_ROLE));
    }

    this.adminUrl = PostgresSupport.createDatabase(database);
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(database));

    PostgresSupport.execAdminOn(adminUrl, "GRANT ALL ON SCHEMA public TO " + ownerRole);
    PostgresSupport.execAdminOn(adminUrl, "GRANT CREATE ON DATABASE " + database + " TO " + ownerRole);

    this.ownerDataSource = PostgresSupport.dataSource(adminUrl, ownerRole, ownerPw);
    cleanups.push(ownerDataSource::close);
  }

  /** Provision + run every committed migration as the migration owner; both context roles are auto-granted. */
  public static KnowledgeEngineProvisioning migrated() {
    KnowledgeEngineProvisioning p = new KnowledgeEngineProvisioning(true);
    p.migrate(p.ownerDataSource);
    return p;
  }

  /** Provision + migrate with NO context role present (proves the grant blocks are a safe no-op). */
  public static KnowledgeEngineProvisioning migratedWithoutContextRoles() {
    KnowledgeEngineProvisioning p = new KnowledgeEngineProvisioning(false);
    p.migrate(p.ownerDataSource);
    return p;
  }

  public void migrate(DataSource dataSource) {
    Flyway.configure()
        .dataSource(dataSource)
        .locations("classpath:db/migration")
        .table("flyway_schema_history")
        .cleanDisabled(true)
        .validateMigrationNaming(true)
        .load()
        .migrate();
  }

  public HikariDataSource ownerConnection() {
    return ownerDataSource;
  }

  public HikariDataSource poolAs(String role, String password) {
    HikariDataSource ds = PostgresSupport.dataSource(adminUrl, role, password);
    cleanups.push(ds::close);
    return ds;
  }

  /** A NEW schema-bound {@link ContextBoundDataSource} as the runtime role. Caller closes it. */
  public ContextBoundDataSource newRuntimeDataSource() {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(KnowledgeEngineModule.CONTEXT_NAME, adminUrl, SCHEMA, RUNTIME_ROLE, RUNTIME_PW, 4));
  }

  /** A NEW schema-bound {@link ContextBoundDataSource} as the import-only backfill role. Caller closes it. */
  public ContextBoundDataSource newBackfillDataSource() {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec("knowledge-engine-backfill", adminUrl, SCHEMA, BACKFILL_ROLE, BACKFILL_PW, 2));
  }

  /**
   * Synthetic rows for every append-only table (and the parents they need), written through any
   * {@link JdbcClient} that may INSERT them. Fixed ids, synthetic values only — no real content.
   */
  public static final class Fixtures {

    public static final UUID CONCEPT = UUID.fromString("00000000-0000-4000-8000-00000000c001");
    public static final UUID CONCEPT_2 = UUID.fromString("00000000-0000-4000-8000-00000000c002");
    public static final UUID FACT_NODE = UUID.fromString("00000000-0000-4000-8000-00000000f001");
    public static final UUID BLOCK = UUID.fromString("00000000-0000-4000-8000-00000000b001");
    public static final UUID RFC = UUID.fromString("00000000-0000-4000-8000-00000000e001");
    public static final UUID OWNER = UUID.fromString("00000000-0000-4000-8000-00000000a001");
    public static final UUID CONTENT_VERSION = UUID.fromString("00000000-0000-4000-8000-00000000d001");
    public static final String VAL_ID = "VAL-1001";
    public static final String HASH = "0".repeat(64);

    private Fixtures() {}

    public static void concept(JdbcClient jdbc, UUID id, String name) {
      jdbc.sql(
              "INSERT INTO knowledge_engine.concept (id, unit_owner_id, domain_owner_id, created_at, updated_at,"
                  + " canonical_name, short_definition, subject, lifecycle_status)"
                  + " VALUES (?::uuid, ?::uuid, ?::uuid, now(), now(), ?, 'synthetic definition', 'tarih', 'published')")
          .params(id.toString(), OWNER.toString(), OWNER.toString(), name)
          .update();
    }

    /** The parents (concepts, fact node, block, validation rule, rfc) — mutable header rows. */
    public static void parents(JdbcClient jdbc) {
      concept(jdbc, CONCEPT, "synthetic concept one");
      concept(jdbc, CONCEPT_2, "synthetic concept two");
      jdbc.sql(
              "INSERT INTO knowledge_engine.fact_node (id, unit_owner_id, domain_owner_id, created_at, updated_at,"
                  + " concept_id, volatility_tier, latest_published_version)"
                  + " VALUES (?::uuid, ?::uuid, ?::uuid, now(), now(), ?::uuid, 'stable', NULL)")
          .params(FACT_NODE.toString(), OWNER.toString(), OWNER.toString(), CONCEPT.toString())
          .update();
      jdbc.sql(
              "INSERT INTO knowledge_engine.block (id, unit_owner_id, domain_owner_id, created_at, updated_at, type,"
                  + " plane, subject, status, scope, latest_published_version, supports_ref)"
                  + " VALUES (?::uuid, ?::uuid, ?::uuid, now(), now(), 'definition', 'knowledge', 'tarih', 'draft',"
                  + " 'KPSS/tr-TR', NULL, NULL)")
          .params(BLOCK.toString(), OWNER.toString(), OWNER.toString())
          .update();
      jdbc.sql(
              "INSERT INTO knowledge_engine.validation_rule (val_id, source_code, level, category, overridable)"
                  + " VALUES (?, 'SYN-01', 'L1_SYNTAX', 'mandatory', false)")
          .param(VAL_ID)
          .update();
      jdbc.sql("INSERT INTO knowledge_engine.rfc (id, stage, proposed_by, created_at) VALUES (?::uuid, 'draft', ?::uuid, now())")
          .params(RFC.toString(), OWNER.toString())
          .update();
    }

    /** One row in each of the 13 append-only tables (requires {@link #parents}). */
    public static void appendOnlyRows(JdbcClient jdbc) {
      String o = OWNER.toString();
      jdbc.sql("INSERT INTO knowledge_engine.fact_node_version (fact_node_id, version, canonical_value, created_at) VALUES (?::uuid, '1.0.0', 'v', now())")
          .param(FACT_NODE.toString())
          .update();
      jdbc.sql("INSERT INTO knowledge_engine.block_version (block_id, version, body, created_at, created_by) VALUES (?::uuid, '1.0.0', '{}'::jsonb, now(), ?::uuid)")
          .params(BLOCK.toString(), o)
          .update();
      jdbc.sql(
              "INSERT INTO knowledge_engine.concept_lifecycle_event (id, concept_id, op, payload, actor, reason, created_at)"
                  + " VALUES (gen_random_uuid(), ?::uuid, 'rename', '{}'::jsonb, ?::uuid, 'synthetic', now())")
          .params(CONCEPT.toString(), o)
          .update();
      jdbc.sql(
              "INSERT INTO knowledge_engine.review_record (id, content_ref, content_version, reviewer_id, outcome, violated_codes,"
                  + " rule_versions, created_at) VALUES (gen_random_uuid(), 'block:x', '1.0.0', ?::uuid, 'approve', '{}', 'r1', now())")
          .param(o)
          .update();
      jdbc.sql(
              "INSERT INTO knowledge_engine.validation_result (id, seq, entity_ref, version, overall, violated_codes, loci,"
                  + " registry_version) VALUES (gen_random_uuid(), 1, 'block:x', NULL, 'pass', '{}', '{}', 'reg-1')")
          .update();
      jdbc.sql("INSERT INTO knowledge_engine.audit_log (id, rule_ref, actor_id, action, created_at) VALUES (gen_random_uuid(), ?, ?::uuid, 'syn', now())")
          .params(VAL_ID, o)
          .update();
      jdbc.sql(
              "INSERT INTO knowledge_engine.governance_event (id, event_type, entity_ref, actor_user_id, actor_role, payload, created_at)"
                  + " VALUES (gen_random_uuid(), 'ownership_transfer', 'block:x', ?::uuid, 'unit_owner', '{}'::jsonb, now())")
          .param(o)
          .update();
      jdbc.sql("INSERT INTO knowledge_engine.adr (id, rfc_id, created_at) VALUES (gen_random_uuid(), ?::uuid, now())").param(RFC.toString()).update();
      for (String table : new String[] {"exception_record", "override_record"}) {
        jdbc.sql(
                "INSERT INTO knowledge_engine." + table + " (id, rule, scope, reason, approver_id, review_date)"
                    + " VALUES (gen_random_uuid(), ?, 'block:x', 'synthetic', ?::uuid, now())")
            .params(VAL_ID, o)
            .update();
      }
      contentVersion(jdbc, CONTENT_VERSION, BLOCK, 1);
      jdbc.sql(
              "INSERT INTO knowledge_engine.legacy_ke_artifact_map (legacy_ref, artifact_kind, artifact_id, legacy_semver,"
                  + " legacy_status, content_version_id, disposition, reason, recorded_at)"
                  + " VALUES ('block:syn@1.0.0', 'block', ?::uuid, '1.0.0', 'published', ?::uuid, 'CONTENT_VERSION', NULL, now())")
          .params(BLOCK.toString(), CONTENT_VERSION.toString())
          .update();
      jdbc.sql(
              "INSERT INTO knowledge_engine.knowledge_engine_role_grant (user_id, role, source, recorded_at)"
                  + " VALUES (?::uuid, 'author', 'synthetic-snapshot', now())")
          .param(o)
          .update();
    }

    public static void contentVersion(JdbcClient jdbc, UUID id, UUID blockId, int sequence) {
      jdbc.sql(
              "INSERT INTO knowledge_engine.content_version (id, artifact_kind, artifact_id, publish_sequence, legacy_semver,"
                  + " body, content_hash, origin, published_at, published_at_source)"
                  + " VALUES (?::uuid, 'block', ?::uuid, ?, '1.0.0', '{}'::jsonb, ?, ?, now(), ?)")
          .params(
              id.toString(),
              blockId.toString(),
              sequence,
              HASH,
              sequence == 1 ? "MIGRATION_BASELINE" : "LEGACY_SHADOW",
              sequence == 1 ? "MIGRATION_TIME" : "LEGACY_FACT")
          .update();
    }
  }

  @Override
  public void close() {
    while (!cleanups.isEmpty()) {
      try {
        cleanups.pop().run();
      } catch (RuntimeException ignored) {
        // best-effort hygiene
      }
    }
  }
}
