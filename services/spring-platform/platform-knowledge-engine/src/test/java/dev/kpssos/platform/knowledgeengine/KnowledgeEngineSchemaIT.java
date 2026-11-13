package dev.kpssos.platform.knowledgeengine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowSchema;
import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning.Fixtures;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the Knowledge Engine schema shape (V016) and its database-level invariants
 * (MIGRATION_ROADMAP §M15, Wave 5 W5-A). Everything here is driven as the schema OWNER, so it proves
 * the DATABASE enforces the invariant, not merely the runtime role's missing grants. The mirror is
 * checked against {@code w5a/ke-schema-manifest.json}, which is generated from the Core Drizzle
 * definitions and kept fresh by a vitest gate — never against a hand-typed list.
 */
class KnowledgeEngineSchemaIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Pattern QUOTED = Pattern.compile("'((?:[^']|'')*)'");

  // The check fingerprint: the SAME rules as fingerprintCheck() in
  // services/spring-platform/scripts/generate-ke-schema-manifest.ts, plus dropping pg's ::type casts.
  private static final Pattern TOKEN = Pattern.compile("'((?:[^']|'')*)'|\"(?:[^\"]|\"\")*\"");
  private static final Pattern CAST =
      Pattern.compile(
          "::\\s*(?:text|character varying|varchar|integer|bigint|smallint|numeric|boolean|uuid|jsonb"
              + "|timestamp with time zone|timestamp without time zone)(?:\\(\\d+(?:,\\d+)?\\))?(?:\\[\\])?");
  private static final Pattern OPERATOR =
      Pattern.compile("\\bIS\\s+NOT\\s+NULL\\b|\\bIS\\s+NULL\\b|\\bIN\\s*\\(|=\\s*ANY\\b|>=|<=|<>|!=|~\\*?|>|<|=", Pattern.CASE_INSENSITIVE);
  private static final Pattern NUMBER = Pattern.compile("(?<![A-Za-z0-9_$.])\\d+(?:\\.\\d+)?(?![A-Za-z0-9_])");

  /** Documented, deliberate deviations from Core (V016 header): identity columns become NOT NULL UNIQUE carried values. */
  private static final Set<String> EXTRA_UNIQUES = Set.of("validation_result.validation_result_seq_key");

  private static JsonNode manifest;

  @BeforeAll
  static void loadManifest() throws IOException {
    try (InputStream in = KnowledgeEngineSchemaIT.class.getResourceAsStream("/w5a/ke-schema-manifest.json")) {
      assertThat(in).as("the generated manifest is on the test classpath").isNotNull();
      manifest = JSON.readTree(in);
    }
    assertThat(manifest.path("tableCount").asInt()).isEqualTo(31);
    try (InputStream in = KnowledgeEngineSchemaIT.class.getResourceAsStream("/w5a/ke-mirror-tables.json")) {
      assertThat(in).as("the closed mirror list is on the test classpath").isNotNull();
      assertThat(strings(JSON.readTree(in).path("mirrorTables")))
          .as("the generator's closed mirror list IS KnowledgeEngineSchema.MIRROR_TABLES")
          .containsExactlyElementsOf(KnowledgeEngineSchema.MIRROR_TABLES);
    }
  }

  /** literals in order | sorted operators | numbers in order — see the TOKEN/CAST/OPERATOR/NUMBER patterns. */
  static String fingerprint(String expression) {
    List<String> literals = new ArrayList<>();
    StringBuilder rest = new StringBuilder();
    Matcher token = TOKEN.matcher(expression);
    while (token.find()) {
      if (token.group(1) != null) literals.add(token.group(1).replace("''", "'"));
      token.appendReplacement(rest, " ");
    }
    token.appendTail(rest);
    String remainder = CAST.matcher(rest).replaceAll(" ");
    List<String> operators = new ArrayList<>();
    Matcher op = OPERATOR.matcher(remainder);
    while (op.find()) {
      String upper = op.group().toUpperCase(java.util.Locale.ROOT).replaceAll("\\s+", " ");
      operators.add(upper.startsWith("IN") || upper.endsWith("ANY") ? "IN" : upper);
    }
    java.util.Collections.sort(operators);
    List<String> numbers = new ArrayList<>();
    Matcher num = NUMBER.matcher(remainder);
    while (num.find()) numbers.add(num.group());
    return literals + " | " + operators + " | " + numbers;
  }

  private static String fingerprint(JsonNode check) {
    return strings(check.path("literals")) + " | " + strings(check.path("operators")) + " | " + strings(check.path("numbers"));
  }

  private static long manifestForeignKeyCount() {
    long n = 0;
    for (JsonNode t : manifest.path("tables")) n += t.path("foreignKeys").size();
    return n;
  }

  private static List<String> strings(JsonNode array) {
    List<String> out = new ArrayList<>();
    array.forEach(n -> out.add(n.asText()));
    return out;
  }

  private static List<String> values(String checkDefinition) {
    List<String> out = new ArrayList<>();
    Matcher m = QUOTED.matcher(checkDefinition);
    while (m.find()) out.add(m.group(1).replace("''", "'"));
    return out;
  }

  // ---- ownership -----------------------------------------------------------------------------

  @Test
  void freshMigrationCreatesTheKnowledgeEngineSchemaWithExactlyItsOwnTables() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());

      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'knowledge_engine'").query(Integer.class).single())
          .isEqualTo(1);
      List<String> tables =
          jdbc.sql("SELECT table_name FROM information_schema.tables WHERE table_schema = 'knowledge_engine' ORDER BY table_name").query(String.class).list();
      // V016's 36 tables plus the four W5-H shadow consumer tables of V018 (receipt, apply cursor, parity incident / report)
      List<String> expectedTables = new ArrayList<>(KnowledgeEngineSchema.allTables());
      expectedTables.addAll(KeShadowSchema.TABLES);
      assertThat(tables).containsExactlyInAnyOrderElementsOf(expectedTables);
      assertThat(tables).hasSize(40);

      Set<String> manifestTables = new TreeSet<>();
      manifest.path("tables").forEach(t -> manifestTables.add(t.path("name").asText()));
      assertThat(manifestTables).as("the mirror is exactly the Core table set").containsExactlyInAnyOrderElementsOf(KnowledgeEngineSchema.MIRROR_TABLES);

      // verified against the REAL committed migration set, never a hardcoded count or list
      List<String> expected = MigrationInventory.versionNumbers().stream().map(v -> String.format("%03d", v)).toList();
      assertThat(
              jdbc.sql("SELECT version FROM flyway_schema_history WHERE version IS NOT NULL AND success ORDER BY installed_rank")
                  .query(String.class)
                  .list())
          .containsExactlyElementsOf(expected);
      assertThat(expected).contains("001", "015", "016", "018");
    }
  }

  /** Column names (declaration order), SQL types, NOT NULL, and native enums as text + an exact CHECK. */
  @Test
  void everyMirrorTableMatchesTheCoreManifestColumnForColumn() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      for (JsonNode table : manifest.path("tables")) {
        String name = table.path("name").asText();
        List<Map<String, Object>> actual =
            jdbc.sql(
                    "SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS not_null,"
                        + " a.atthasdef AS has_default, a.attidentity <> '' AS identity"
                        + " FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace"
                        + " WHERE n.nspname = 'knowledge_engine' AND c.relname = ? AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum")
                .param(name)
                .query()
                .listOfRows();
        assertThat(actual.stream().map(r -> (String) r.get("name")).toList())
            .as("%s columns, in Core declaration order", name)
            .containsExactlyElementsOf(table.path("columns").findValuesAsText("name"));

        int i = 0;
        for (JsonNode column : table.path("columns")) {
          Map<String, Object> row = actual.get(i++);
          String col = column.path("name").asText();
          assertThat(row.get("type")).as("%s.%s type", name, col).isEqualTo(column.path("type").asText());
          assertThat(row.get("not_null")).as("%s.%s NOT NULL", name, col).isEqualTo(column.path("notNull").asBoolean());
          assertThat(row.get("has_default")).as("%s.%s carries NO default (fail-closed import)", name, col).isEqualTo(false);
          assertThat(row.get("identity")).as("%s.%s never mints its own value", name, col).isEqualTo(false);
          if (column.has("enumValues")) {
            String def =
                jdbc.sql(
                        "SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid"
                            + " JOIN pg_namespace n ON n.oid = t.relnamespace"
                            + " WHERE n.nspname = 'knowledge_engine' AND t.relname = ? AND c.conname = ? AND c.contype = 'c'")
                    .params(name, name + "_" + col + "_enum_check")
                    .query(String.class)
                    .optional()
                    .orElseThrow(() -> new AssertionError(name + "." + col + " has no enum check"));
            assertThat(values(def)).as("%s.%s enum values", name, col).containsExactlyElementsOf(strings(column.path("enumValues")));
          }
        }
      }
    }
  }

  @Test
  void primaryKeysUniquesForeignKeysChecksAndIndexesMatchTheCoreManifest() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      for (JsonNode table : manifest.path("tables")) {
        String name = table.path("name").asText();

        List<String> pk =
            jdbc.sql(
                    "SELECT a.attname FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace"
                        + " CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY k(attnum, ord)"
                        + " JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum"
                        + " WHERE n.nspname = 'knowledge_engine' AND t.relname = ? AND c.contype = 'p' ORDER BY k.ord")
                .param(name)
                .query(String.class)
                .list();
        assertThat(pk).as("%s primary key (ids preserved, never re-keyed)", name).containsExactlyElementsOf(strings(table.path("primaryKey")));

        Set<String> uniques = constraintShapes(jdbc, name, "u");
        Set<String> expectedUniques = new TreeSet<>();
        table.path("uniques").forEach(u -> expectedUniques.add(u.path("name").asText() + "(" + String.join(",", strings(u.path("columns"))) + ")"));
        uniques.removeIf(u -> EXTRA_UNIQUES.contains(name + "." + u.substring(0, u.indexOf('('))));
        assertThat(uniques).as("%s unique constraints", name).containsExactlyInAnyOrderElementsOf(expectedUniques);

        Set<String> fks = new TreeSet<>(
            jdbc.sql(
                    "SELECT array_to_string(ARRAY(SELECT a.attname FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)"
                        + "   JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum ORDER BY k.ord), ',')"
                        + " || '->' || r.relname || '(' || array_to_string(ARRAY(SELECT a.attname FROM unnest(c.confkey) WITH ORDINALITY k(attnum, ord)"
                        + "   JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum ORDER BY k.ord), ',') || ')'"
                        + " || ' ON DELETE ' || CASE c.confdeltype WHEN 'c' THEN 'cascade' WHEN 'r' THEN 'restrict' WHEN 'a' THEN 'no action'"
                        + "   WHEN 'n' THEN 'set null' WHEN 'd' THEN 'set default' END"
                        + " FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace"
                        + " JOIN pg_class r ON r.oid = c.confrelid"
                        + " WHERE n.nspname = 'knowledge_engine' AND t.relname = ? AND c.contype = 'f'")
                .param(name)
                .query(String.class)
                .list());
        Set<String> expectedFks = new TreeSet<>();
        table.path("foreignKeys").forEach(
            fk -> expectedFks.add(String.join(",", strings(fk.path("columns"))) + "->" + fk.path("foreignTable").asText()
                + "(" + String.join(",", strings(fk.path("foreignColumns"))) + ") ON DELETE " + fk.path("onDelete").asText()));
        assertThat(fks).as("%s foreign keys", name).containsExactlyInAnyOrderElementsOf(expectedFks);

        Set<String> checks = new TreeSet<>(
            jdbc.sql(
                    "SELECT c.conname FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace"
                        + " WHERE n.nspname = 'knowledge_engine' AND t.relname = ? AND c.contype = 'c'")
                .param(name)
                .query(String.class)
                .list());
        Set<String> expectedChecks = new TreeSet<>();
        table.path("checks").forEach(c -> expectedChecks.add(c.path("name").asText()));
        for (JsonNode column : table.path("columns")) {
          if (column.has("enumValues")) expectedChecks.add(name + "_" + column.path("name").asText() + "_enum_check");
        }
        assertThat(checks).as("%s checks: Core's (same names) + one per mirrored enum", name).containsExactlyInAnyOrderElementsOf(expectedChecks);

        for (JsonNode check : table.path("checks")) {
          String checkName = check.path("name").asText();
          String def =
              jdbc.sql(
                      "SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid"
                          + " JOIN pg_namespace n ON n.oid = t.relnamespace"
                          + " WHERE n.nspname = 'knowledge_engine' AND t.relname = ? AND c.conname = ? AND c.contype = 'c'")
                  .params(name, checkName)
                  .query(String.class)
                  .single();
          assertThat(fingerprint(def))
              .as("%s.%s checks what Core checks (ratified lists, formats, bounds): %s vs Core %s", name, checkName, def,
                  check.path("expression").asText())
              .isEqualTo(fingerprint(check));
        }

        for (JsonNode index : table.path("indexes")) {
          String shape =
              jdbc.sql(
                      "SELECT array_to_string(ARRAY(SELECT a.attname FROM unnest(ix.indkey) WITH ORDINALITY k(attnum, ord)"
                          + "   JOIN pg_attribute a ON a.attrelid = ix.indrelid AND a.attnum = k.attnum ORDER BY k.ord), ',')"
                          + " || CASE WHEN ix.indisunique THEN ' UNIQUE' ELSE '' END"
                          + " FROM pg_index ix JOIN pg_class i ON i.oid = ix.indexrelid JOIN pg_namespace n ON n.oid = i.relnamespace"
                          + " WHERE n.nspname = 'knowledge_engine' AND i.relname = ?")
                  .param(index.path("name").asText())
                  .query(String.class)
                  .optional()
                  .orElseThrow(() -> new AssertionError("missing index " + index.path("name").asText()));
          assertThat(shape)
              .as("index %s columns and uniqueness", index.path("name").asText())
              .isEqualTo(String.join(",", strings(index.path("columns"))) + (index.path("unique").asBoolean() ? " UNIQUE" : ""));
        }
      }
    }
  }

  private static Set<String> constraintShapes(JdbcClient jdbc, String table, String type) {
    return new TreeSet<>(
        jdbc.sql(
                "SELECT c.conname || '(' || array_to_string(ARRAY(SELECT a.attname FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)"
                    + "   JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum ORDER BY k.ord), ',') || ')'"
                    + " FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace"
                    + " WHERE n.nspname = 'knowledge_engine' AND t.relname = ? AND c.contype = ?")
            .params(table, type)
            .query(String.class)
            .list());
  }

  @Test
  void noForeignKeyCrossesTheSchemaBoundaryInEitherDirection() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String fkBetweenSchemas =
          "SELECT count(*)::bigint FROM pg_constraint c"
              + " JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace tn ON tn.oid = t.relnamespace"
              + " JOIN pg_class r ON r.oid = c.confrelid JOIN pg_namespace rn ON rn.oid = r.relnamespace"
              + " WHERE c.contype = 'f' AND ";

      assertThat(jdbc.sql(fkBetweenSchemas + "tn.nspname = 'knowledge_engine' AND rn.nspname <> 'knowledge_engine'").query(Long.class).single())
          .as("no FK from the Knowledge Engine into any other schema")
          .isZero();
      assertThat(jdbc.sql(fkBetweenSchemas + "tn.nspname <> 'knowledge_engine' AND rn.nspname = 'knowledge_engine'").query(Long.class).single())
          .as("no FK from any other schema into the Knowledge Engine")
          .isZero();
      assertThat(jdbc.sql(fkBetweenSchemas + "tn.nspname = 'knowledge_engine' AND rn.nspname = 'knowledge_engine'").query(Long.class).single())
          .as("exactly the mirror's Core FKs + the map -> content_version link + V018's cursor -> incident and receipt -> cursor")
          .isEqualTo(manifestForeignKeyCount() + 3L);
    }
  }

  // ---- append-only enforcement ----------------------------------------------------------------------

  @Test
  void theAppendOnlyTriggerExistsOnExactlyTheVersionHistoryAndEvidenceTables() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      List<String> guarded =
          jdbc.sql(
                  "SELECT DISTINCT c.relname FROM pg_trigger tg JOIN pg_class c ON c.oid = tg.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace"
                      + " JOIN pg_proc f ON f.oid = tg.tgfoid"
                      + " WHERE n.nspname = 'knowledge_engine' AND f.proname = 'reject_mutation' AND NOT tg.tgisinternal")
              .query(String.class)
              .list();
      assertThat(guarded).containsExactlyInAnyOrderElementsOf(KnowledgeEngineSchema.APPEND_ONLY_TABLES);
    }
  }

  @Test
  void everyAppendOnlyTableRejectsUpdateDeleteAndTruncateEvenForTheOwner() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.parents(jdbc);
      Fixtures.appendOnlyRows(jdbc);

      for (String table : KnowledgeEngineSchema.APPEND_ONLY_TABLES) {
        assertThat(jdbc.sql("SELECT count(*)::int FROM knowledge_engine." + table).query(Integer.class).single()).as("%s seeded", table).isEqualTo(1);
        String anyColumn =
            jdbc.sql(
                    "SELECT a.attname FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace"
                        + " WHERE n.nspname = 'knowledge_engine' AND c.relname = ? AND a.attnum = 1")
                .param(table)
                .query(String.class)
                .single();
        assertThatThrownBy(() -> jdbc.sql("UPDATE knowledge_engine." + table + " SET " + anyColumn + " = " + anyColumn).update())
            .as("UPDATE on %s", table)
            .hasStackTraceContaining("is append-only");
        assertThatThrownBy(() -> jdbc.sql("DELETE FROM knowledge_engine." + table).update()).as("DELETE on %s", table).hasStackTraceContaining("is append-only");
        assertThatThrownBy(() -> jdbc.sql("TRUNCATE knowledge_engine." + table + " CASCADE").update())
            .as("TRUNCATE on %s", table)
            .hasStackTraceContaining("is append-only");
        assertThat(jdbc.sql("SELECT count(*)::int FROM knowledge_engine." + table).query(Integer.class).single()).as("%s unchanged", table).isEqualTo(1);
      }
    }
  }

  @Test
  void mutableHeaderRowsStayUpdatableForTheOwnerBecauseOnlyHistoryIsFrozen() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.parents(jdbc);
      assertThat(jdbc.sql("UPDATE knowledge_engine.block SET status = 'review' WHERE id = ?::uuid").param(Fixtures.BLOCK.toString()).update()).isEqualTo(1);
      assertThat(jdbc.sql("UPDATE knowledge_engine.rfc SET stage = 'review'").update()).isEqualTo(1);
    }
  }

  // ---- content_version / legacy map invariants ----------------------------------------------------------

  @Test
  void contentVersionProvenanceHashAndSequenceAreEnforcedByTheDatabase() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.parents(jdbc);
      Fixtures.contentVersion(jdbc, Fixtures.CONTENT_VERSION, Fixtures.BLOCK, 1);

      String insert =
          "INSERT INTO knowledge_engine.content_version (id, artifact_kind, artifact_id, publish_sequence, legacy_semver, body,"
              + " content_hash, origin, published_at, published_at_source) VALUES (gen_random_uuid(), ?, ?::uuid, ?, NULL, '{}'::jsonb, ?, ?, now(), ?)";
      String block = Fixtures.BLOCK.toString();
      assertThatThrownBy(() -> jdbc.sql(insert).params("block", block, 1, Fixtures.HASH, "MIGRATION_BASELINE", "MIGRATION_TIME").update())
          .as("one row per (kind, artifact, sequence)")
          .hasStackTraceContaining("uq_content_version_sequence");
      assertThatThrownBy(() -> jdbc.sql(insert).params("block", block, 2, Fixtures.HASH, "MIGRATION_BASELINE", "MIGRATION_TIME").update())
          .as("a baseline is always sequence 1")
          .hasStackTraceContaining("chk_content_version_provenance");
      assertThatThrownBy(() -> jdbc.sql(insert).params("block", block, 2, Fixtures.HASH, "LEGACY_SHADOW", "MIGRATION_TIME").update())
          .as("a shadow publish carries the fact's commit time")
          .hasStackTraceContaining("chk_content_version_provenance");
      assertThatThrownBy(() -> jdbc.sql(insert).params("block", block, 2, "ABC", "LEGACY_SHADOW", "LEGACY_FACT").update())
          .hasStackTraceContaining("chk_content_version_content_hash");
      assertThatThrownBy(() -> jdbc.sql(insert).params("lesson", block, 2, Fixtures.HASH, "LEGACY_SHADOW", "LEGACY_FACT").update())
          .hasStackTraceContaining("chk_content_version_artifact_kind");
      assertThatThrownBy(() -> jdbc.sql(insert).params("block", block, 0, Fixtures.HASH, "LEGACY_SHADOW", "LEGACY_FACT").update())
          .hasStackTraceContaining("chk_content_version_publish_sequence");
      jdbc.sql(insert).params("block", block, 2, Fixtures.HASH, "LEGACY_SHADOW", "LEGACY_FACT").update();
    }
  }

  @Test
  void theLegacyMapLinksOnlyToAContentVersionOfTheSameArtifactAndRecordsAReasonWhenThereIsNone() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.parents(jdbc);
      Fixtures.contentVersion(jdbc, Fixtures.CONTENT_VERSION, Fixtures.BLOCK, 1);
      String insert =
          "INSERT INTO knowledge_engine.legacy_ke_artifact_map (legacy_ref, artifact_kind, artifact_id, legacy_semver, legacy_status,"
              + " content_version_id, disposition, reason, recorded_at) VALUES (?, ?, ?::uuid, NULL, ?, ?::uuid, ?, ?, now())";
      String cv = Fixtures.CONTENT_VERSION.toString();

      assertThatThrownBy(() -> jdbc.sql(insert).params("block:other", "block", UUID.randomUUID().toString(), "published", cv, "CONTENT_VERSION", null).update())
          .as("the content version must belong to the SAME artifact")
          .hasStackTraceContaining("fk_legacy_ke_artifact_map_content_version");
      assertThatThrownBy(() -> jdbc.sql(insert).params("block:a", "block", Fixtures.BLOCK.toString(), "published", null, "CONTENT_VERSION", null).update())
          .hasStackTraceContaining("chk_legacy_ke_artifact_map_link");
      assertThatThrownBy(() -> jdbc.sql(insert).params("block:b", "block", Fixtures.BLOCK.toString(), "archived", null, "NO_CONTENT_VERSION", null).update())
          .as("NO_CONTENT_VERSION records its reason (D1)")
          .hasStackTraceContaining("chk_legacy_ke_artifact_map_reason");

      jdbc.sql(insert).params("block:c", "block", Fixtures.BLOCK.toString(), "published", cv, "CONTENT_VERSION", null).update();
      jdbc.sql(insert).params("block:d", "block", Fixtures.BLOCK.toString(), "archived", null, "NO_CONTENT_VERSION", "archived before the baseline").update();
      assertThatThrownBy(() -> jdbc.sql(insert).params("block:d", "block", Fixtures.BLOCK.toString(), "draft", null, "UNPUBLISHED", null).update())
          .as("one row per legacy ref, never renamed in place")
          .isInstanceOf(RuntimeException.class);
    }
  }

  @Test
  void theMirrorRejectsAMissingValueInsteadOfInventingOne() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThatThrownBy(() -> jdbc.sql("INSERT INTO knowledge_engine.duplicate_check (outcome) VALUES ('none')").update())
          .as("no generated id: Core ids are always carried")
          .hasStackTraceContaining("null value in column \"id\"");
      assertThatThrownBy(() -> jdbc.sql("INSERT INTO knowledge_engine.duplicate_check (id, outcome) VALUES (gen_random_uuid(), 'other')").update())
          .hasStackTraceContaining("duplicate_check_outcome_enum_check");
    }
  }

  @Test
  void theOutboxKeepsTheSharedShapeAndTheSixteenKilobyteCap() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThat(
              jdbc.sql(
                      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'knowledge_engine'"
                          + " AND table_name = 'platform_outbox' ORDER BY ordinal_position")
                  .query(String.class)
                  .list())
          .containsExactly(
              "event_id", "event_type", "contract_version", "aggregate_type", "aggregate_id", "envelope", "created_at", "processed_at",
              "attempt_count", "last_error");
      assertThat(
              jdbc.sql(
                      "SELECT c.conname FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace"
                          + " WHERE n.nspname = 'knowledge_engine' AND t.relname = 'platform_outbox' AND c.contype = 'c' ORDER BY 1")
                  .query(String.class)
                  .list())
          .containsExactly(
              "chk_knowledge_engine_outbox_attempt_count", "chk_knowledge_engine_outbox_envelope_size", "chk_knowledge_engine_outbox_last_error_len");
      String check =
          jdbc.sql(
                  "SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c WHERE c.conname = 'chk_knowledge_engine_outbox_envelope_size'")
              .query(String.class)
              .single();
      assertThat(check).contains("16384");
    }
  }

  // ---- local rollback semantics -------------------------------------------------------------------------

  @Test
  void droppingTheKnowledgeEngineSchemaAloneLeavesEveryOtherSchemaUntouched() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String snapshotSql =
          "SELECT table_schema || '.' || table_name FROM information_schema.tables"
              + " WHERE table_schema NOT IN ('knowledge_engine', 'pg_catalog', 'information_schema') ORDER BY 1";
      List<String> before = jdbc.sql(snapshotSql).query(String.class).list();
      assertThat(before).isNotEmpty();
      Set<String> schemas = before.stream().map(s -> s.substring(0, s.indexOf('.'))).collect(Collectors.toCollection(LinkedHashSet::new));
      assertThat(schemas)
          .contains("account_lifecycle", "curriculum_registry", "exam_catalog", "preparation", "public");

      jdbc.sql("DROP SCHEMA knowledge_engine CASCADE").update(); // would fail loudly if anything outside depended on it

      assertThat(jdbc.sql(snapshotSql).query(String.class).list()).isEqualTo(before);
      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'knowledge_engine'").query(Integer.class).single()).isZero();
    }
  }

  @Test
  void aDatabaseWithNoContextRolesStillMigratesCleanlyBecauseTheGrantBlocksAreASafeNoOp() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThat(jdbc.sql("SELECT count(*)::int FROM pg_roles WHERE rolname LIKE 'kpss_knowledge_engine_%'").query(Integer.class).single()).isZero();
      assertThat(
              jdbc.sql(
                      "SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace"
                          + " WHERE n.nspname = 'knowledge_engine' AND c.relkind = 'r' AND c.relacl IS NOT NULL")
                  .query(Integer.class)
                  .single())
          .as("no table carries any grant")
          .isZero();
      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'knowledge_engine'").query(Integer.class).single()).isEqualTo(1);
    }
  }
}
