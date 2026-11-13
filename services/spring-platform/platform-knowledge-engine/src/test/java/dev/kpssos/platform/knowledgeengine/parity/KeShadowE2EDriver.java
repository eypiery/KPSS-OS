package dev.kpssos.platform.knowledgeengine.parity;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.CrossRuntimeNode;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService;
import dev.kpssos.platform.knowledgeengine.backfill.FileLegacyAuthoringSnapshotSource;
import dev.kpssos.platform.knowledgeengine.shadow.KeBackboneReader;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowConsumer;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowResult;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowRuntimeGuard;
import dev.kpssos.platform.knowledgeengine.shadow.ShadowConsumerName;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W5-I — the SPRING half of the cross-runtime shadow e2e ({@code src/test/w5-ke-shadow-e2e.test.ts}), a TEST-ONLY
 * long-running child process (the {@code CrossRuntimeNode} protocol, mirrored: here Node drives Java).
 *
 * <p>On start it provisions, on the Spring suite's real PostgreSQL 17 container ({@link PostgresSupport}): a
 * disposable Knowledge Engine datastore migrated with the REAL committed migrations (V001 → head) and its runtime /
 * backfill roles ({@link KnowledgeEngineProvisioning}), and a disposable platform backbone database whose
 * {@code platform_event_backbone} table the REAL foundation {@link PostgresEventBackbone} creates, with a narrow
 * read-only role for the consumer. It prints ONE {@code XRT-READY <json>} line (local URLs and the synthetic test
 * credentials of those throwaway databases) and then serves one JSON command per stdin line, answering each with one
 * {@code XRT-RESULT <json>} line:
 *
 * <ul>
 *   <li>{@code backfill {dir, runKey}} — the REAL W5-F {@link AuthoringBackfillService} over the Core export directory;
 *   <li>{@code drain} — the REAL, deliberately unwired shadow consumer assembled exactly like an operator entry point
 *       would ({@link KeShadowRuntimeGuard#verify} on the runtime role, then {@link KeShadowConsumer#create} over a
 *       {@link KeBackboneReader} on the narrow read-only backbone role) drained to quiescence;
 *   <li>{@code reconcile {dir}} — {@link KeParityReconciler} (no row recorded);
 *   <li>{@code state} — the shadow cursor, incident and report counts;
 *   <li>{@code ownerUpdate {sql}} / {@code ownerQuery {sql}} — SQL as the datastore owner (drift injection, reads);
 *   <li>{@code forgeContentBody {id, body}} — a superuser, replica-mode rewrite of one append-only ContentVersion body
 *       (drift injection only);
 *   <li>{@code shutdown}.
 * </ul>
 *
 * The recorded report is NOT made here: the e2e runs it through the operator entry point {@link KeParityCli} (main code,
 * via {@code scripts/ke/run-parity.ts}). The drain lives here (test code) because nothing in main code outside the
 * {@code shadow} package may reference the unwired consumer ({@code KeShadowArchTest}). Synthetic identifiers and
 * passwords only; nothing here touches a non-local database.
 */
public final class KeShadowE2EDriver {

  static final String READER_ROLE = "kpss_ke_e2e_backbone_reader";
  static final String READER_PW = "syn_ke_e2e_backbone_reader_pw"; // synthetic — never a real secret

  private static final ObjectMapper JSON = new ObjectMapper();

  private final Deque<Runnable> cleanups = new ArrayDeque<>();
  private final KnowledgeEngineProvisioning ke;
  private final ContextBoundDataSource runtime;
  private final ContextBoundDataSource backfill;
  private final String backboneJdbc;
  private final HikariDataSource backboneReader;

  private KeShadowE2EDriver() {
    this.ke = KnowledgeEngineProvisioning.migrated();
    cleanups.push(ke::close);
    this.runtime = ke.newRuntimeDataSource();
    cleanups.push(runtime::close);
    this.backfill = ke.newBackfillDataSource();
    cleanups.push(backfill::close);

    String backboneDb = "ke_e2e_bb_" + Long.toHexString(System.nanoTime());
    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + READER_ROLE);
    PostgresSupport.execAdmin("CREATE ROLE " + READER_ROLE + " LOGIN PASSWORD '" + READER_PW + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + READER_ROLE));
    this.backboneJdbc = PostgresSupport.createDatabase(backboneDb);
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(backboneDb));
    HikariDataSource admin = PostgresSupport.dataSource(backboneJdbc, PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    try {
      new PostgresEventBackbone(admin, JSON); // ensureSchema(): the REAL platform_event_backbone table
    } finally {
      admin.close();
    }
    PostgresSupport.execAdminOn(backboneJdbc, "GRANT CONNECT ON DATABASE " + backboneDb + " TO " + READER_ROLE);
    PostgresSupport.execAdminOn(backboneJdbc, "GRANT USAGE ON SCHEMA public TO " + READER_ROLE);
    PostgresSupport.execAdminOn(backboneJdbc, "GRANT SELECT ON platform_event_backbone TO " + READER_ROLE);
    this.backboneReader = PostgresSupport.dataSource(backboneJdbc, READER_ROLE, READER_PW);
    cleanups.push(backboneReader::close);
  }

  public static void main(String[] args) throws Exception {
    PrintStream out = new PrintStream(System.out, true, StandardCharsets.UTF_8);
    KeShadowE2EDriver driver = new KeShadowE2EDriver();
    try {
      out.println("XRT-READY " + JSON.writeValueAsString(driver.ready()));
      BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
      for (String line = in.readLine(); line != null; line = in.readLine()) {
        if (line.isBlank()) {
          continue;
        }
        JsonNode command = JSON.readTree(line);
        ObjectNode result;
        try {
          result = driver.handle(command);
          result.put("ok", true);
        } catch (RuntimeException failure) {
          result = JSON.createObjectNode();
          result.put("ok", false);
          result.put("error", failure.getClass().getSimpleName() + ": " + failure.getMessage());
        }
        out.println("XRT-RESULT " + JSON.writeValueAsString(result));
        if ("shutdown".equals(command.path("cmd").asText())) {
          break;
        }
      }
    } finally {
      driver.close();
    }
    System.exit(0);
  }

  private ObjectNode ready() {
    ObjectNode r = JSON.createObjectNode();
    r.put("adminUrl", CrossRuntimeNode.postgresUrl(PostgresSupport.adminJdbcUrl(), PostgresSupport.adminUser(), PostgresSupport.adminPassword()));
    r.put("backboneUrl", CrossRuntimeNode.postgresUrl(backboneJdbc, PostgresSupport.adminUser(), PostgresSupport.adminPassword()));
    r.put("backboneJdbcUrl", stripQuery(backboneJdbc));
    r.put("backboneReaderUser", READER_ROLE);
    r.put("backboneReaderPassword", READER_PW);
    r.put("keJdbcUrl", stripQuery(ke.adminUrl));
    r.put("keDatabase", ke.database);
    r.put("runtimeUser", KnowledgeEngineProvisioning.RUNTIME_ROLE);
    r.put("runtimePassword", KnowledgeEngineProvisioning.RUNTIME_PW);
    return r;
  }

  private static String stripQuery(String jdbcUrl) {
    int q = jdbcUrl.indexOf('?');
    return q < 0 ? jdbcUrl : jdbcUrl.substring(0, q);
  }

  private ObjectNode handle(JsonNode command) {
    String cmd = command.path("cmd").asText();
    return switch (cmd) {
      case "backfill" -> backfill(Path.of(command.path("dir").asText()), command.path("runKey").asText());
      case "drain" -> drain();
      case "reconcile" -> reconcile(Path.of(command.path("dir").asText()));
      case "state" -> state();
      case "ownerUpdate" -> {
        ObjectNode r = JSON.createObjectNode();
        r.put("updated", owner().sql(command.path("sql").asText()).update());
        yield r;
      }
      case "ownerQuery" -> {
        ObjectNode r = JSON.createObjectNode();
        ArrayNode rows = r.putArray("rows");
        for (Map<String, Object> row : owner().sql(command.path("sql").asText()).query().listOfRows()) {
          ObjectNode o = rows.addObject();
          row.forEach((k, v) -> o.put(k, v == null ? null : v.toString()));
        }
        yield r;
      }
      case "forgeContentBody" -> {
        String body = command.path("body").asText().replace("'", "''");
        String id = command.path("id").asText();
        if (!id.matches("[0-9a-f-]{36}")) {
          throw new IllegalArgumentException("not a uuid");
        }
        PostgresSupport.execAdminOn(
            ke.adminUrl,
            "SET session_replication_role = replica; UPDATE knowledge_engine.content_version SET body = '" + body + "'::jsonb WHERE id = '" + id + "'::uuid");
        yield JSON.createObjectNode();
      }
      case "shutdown" -> JSON.createObjectNode();
      default -> throw new IllegalArgumentException("unknown command " + cmd);
    };
  }

  private JdbcClient owner() {
    return JdbcClient.create(ke.ownerConnection());
  }

  private ObjectNode backfill(Path dir, String runKey) {
    AuthoringBackfillService.BackfillResult result =
        new AuthoringBackfillService(
                backfill,
                new FileLegacyAuthoringSnapshotSource(dir),
                JSON,
                Clock.systemUTC(),
                AuthoringBackfillService.Options.DEFAULTS,
                AuthoringBackfillService.CommitHook.NONE)
            .run(runKey);
    ObjectNode r = JSON.createObjectNode();
    r.put("runKey", result.runKey());
    r.put("watermark", result.watermark());
    r.put("outcome", result.outcome().name());
    r.put("rowsInserted", result.rowsInserted());
    r.put("roleGrantsInserted", result.roleGrantsInserted());
    r.put("contentVersionsMinted", result.contentVersionsMinted());
    return r;
  }

  private ObjectNode drain() {
    KeShadowRuntimeGuard.verify(runtime);
    KeShadowConsumer consumer = KeShadowConsumer.create(new KeBackboneReader(backboneReader), runtime, new OutboxStore(runtime.jdbc(), JSON));
    KeShadowResult d = consumer.drainToQuiescence(KeBackboneReader.MAX_BATCH, 10_000);
    ObjectNode r = JSON.createObjectNode();
    r.put("examined", d.examined());
    r.put("applied", d.applied());
    r.put("actorUnresolved", d.actorUnresolved());
    r.put("duplicates", d.duplicates());
    r.put("snapshotCovered", d.snapshotCovered());
    r.put("incidents", d.incidents());
    r.put("failed", d.failed());
    r.put("streamHalted", d.streamHalted());
    r.put("notReady", d.notReady());
    r.put("appliedSequence", d.appliedSequence());
    r.put("backlog", consumer.backlog());
    return r;
  }

  private ObjectNode reconcile(Path dir) {
    KeParityReport report = KeParityReconciler.consistent(runtime.dataSource()).reconcile(new FileLegacyAuthoringSnapshotSource(dir));
    ObjectNode r = JSON.createObjectNode();
    r.put("verdict", report.verdict());
    r.put("watermark", report.watermark());
    r.put("driftCount", report.driftCount());
    r.put("knownDifferenceCount", report.knownDifferenceCount());
    r.put("artifactSha256", report.artifactSha256());
    r.set("report", report.toJson());
    return r;
  }

  private ObjectNode state() {
    JdbcClient o = owner();
    ObjectNode r = JSON.createObjectNode();
    o.sql(
            "SELECT applied_sequence, status, applied_count, unresolved_actor_count FROM knowledge_engine.knowledge_engine_apply_cursor"
                + " WHERE consumer_name = ? AND stream_key = ?")
        .params(ShadowConsumerName.KNOWLEDGE_ENGINE_SHADOW.value(), KeShadowConsumer.GLOBAL_STREAM)
        .query()
        .listOfRows()
        .forEach(
            row -> {
              ObjectNode c = r.putObject("cursor");
              c.put("appliedSequence", ((Number) row.get("applied_sequence")).longValue());
              c.put("status", (String) row.get("status"));
              c.put("appliedCount", ((Number) row.get("applied_count")).longValue());
              c.put("unresolvedActorCount", ((Number) row.get("unresolved_actor_count")).longValue());
            });
    r.put("parityIncidents", o.sql("SELECT count(*) FROM knowledge_engine.parity_incident").query(Long.class).single());
    r.put("parityReports", o.sql("SELECT count(*) FROM knowledge_engine.parity_report").query(Long.class).single());
    r.put("receipts", o.sql("SELECT count(*) FROM knowledge_engine.knowledge_engine_shadow_receipt").query(Long.class).single());
    r.put("contentVersions", o.sql("SELECT count(*) FROM knowledge_engine.content_version").query(Long.class).single());
    return r;
  }

  private void close() {
    while (!cleanups.isEmpty()) {
      try {
        cleanups.pop().run();
      } catch (RuntimeException ignored) {
        // best-effort hygiene
      }
    }
  }
}
