package dev.kpssos.platform.knowledgeengine.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * A literal-string scan of the committed W5-H {@code src/main} shadow sources and of V018 (the Account
 * {@code AccountRegistrationShadowSourceScanTest} precedent). The consumer reads ONLY the Knowledge Engine fact type,
 * never writes the V018 tables with raw SQL (only through the SECURITY DEFINER functions), never names the backfill
 * role, carries no cutover / target-authority language, no provider credential, and V018 grants nothing to the backfill
 * role or to PUBLIC.
 */
class KeShadowSourceScanTest {

  private static final List<String> FORBIDDEN_IN_SHADOW =
      List.of(
          "account.registered", // another context's event type
          "kpss_knowledge_engine_backfill", // the backfill role is never the event consumer
          "INSERT INTO knowledge_engine.knowledge_engine_shadow_receipt",
          "UPDATE knowledge_engine.knowledge_engine_apply_cursor",
          "INSERT INTO knowledge_engine.parity_incident",
          "INSERT INTO knowledge_engine.parity_report",
          "DELETE FROM",
          "GRANT ",
          "auth.users",
          "SERVICE_ROLE",
          "service_role_key",
          "createAdminClient",
          "TARGET_AUTHORITY",
          "writer switch",
          "cutover routing");

  @Test
  void the_shadow_main_sources_respect_every_scope_fence() throws IOException {
    Path root = locate("src/main/java/dev/kpssos/platform/knowledgeengine/shadow");
    List<String> hits = new ArrayList<>();
    int scanned = 0;
    try (Stream<Path> files = Files.walk(root)) {
      for (Path file : (Iterable<Path>) files.filter(f -> f.toString().endsWith(".java"))::iterator) {
        scanned++;
        String content = Files.readString(file, StandardCharsets.UTF_8);
        for (String token : FORBIDDEN_IN_SHADOW) {
          if (content.contains(token)) hits.add(file.getFileName() + " :: " + token);
        }
      }
    }
    assertThat(scanned).isGreaterThan(5);
    assertThat(hits).isEmpty();
  }

  @Test
  void v018_grants_nothing_to_the_backfill_role_or_public_and_revokes_every_write_path_from_public() throws IOException {
    Path migration =
        locate("../platform-foundation/src/main/resources/db/migration").resolve("V018__knowledge_engine_shadow_consumer.sql");
    String sql = Files.readString(migration, StandardCharsets.UTF_8);
    String upper = sql.toUpperCase(Locale.ROOT);
    assertThat(sql).doesNotContainPattern("GRANT[^;]*kpss_knowledge_engine_backfill");
    assertThat(upper).doesNotContainPattern("GRANT[^;]*TO\\s+PUBLIC");
    assertThat(upper).doesNotContain("DROP TABLE").doesNotContain("ALTER TABLE KNOWLEDGE_ENGINE.CONTENT_VERSION");
    for (String function :
        List.of(
            "shadow_open_cursor", "shadow_claim_cursor", "shadow_record_applied", "shadow_record_incident", "record_parity_report",
            "shadow_require_backfill_settled")) {
      assertThat(sql).contains("REVOKE ALL ON FUNCTION knowledge_engine." + function + "(");
      assertThat(sql).containsPattern("FUNCTION knowledge_engine\\." + function + "\\([^$]*SECURITY DEFINER\\s+SET search_path = pg_catalog, pg_temp");
    }
    assertThat(sql).doesNotContainPattern("(?i)read[_-]?api|learner_home|projection");
  }

  private static Path locate(String relative) {
    Path base = Path.of("").toAbsolutePath();
    for (Path candidate : List.of(base.resolve(relative), base.resolve("platform-knowledge-engine").resolve(relative))) {
      if (Files.isDirectory(candidate)) return candidate.normalize();
    }
    throw new IllegalStateException("cannot locate " + relative + " from " + base);
  }
}
