package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * A literal-string scan of the committed W2-D {@code src/main} shadow sources. The consumer
 * reads ONLY {@code account.registered}; it never names the status-change / deletion-request
 * event types, never the W2-C backfill role, never a lifecycle-transition primitive, never
 * cutover / target-authority language, never a Supabase admin credential or {@code auth.users}.
 */
class AccountRegistrationShadowSourceScanTest {

  private static final List<String> FORBIDDEN =
      List.of(
          "account.status.changed", // never consumed / produced by the shadow
          "account.deletion_requested",
          "apply_standing_transition", // the shadow never transitions standing
          "account_initialization_checkpoint", // W2-C state is out of scope
          "kpss_account_lifecycle_backfill", // the backfill role is not the event consumer
          "auth.users",
          "SERVICE_ROLE",
          "service_role_key",
          "createAdminClient",
          "SupabaseClient",
          "TARGET_AUTHORITY",
          "writer switch",
          "cutover routing");

  @Test
  void w2dShadowMainSourcesRespectEveryScopeFence() throws IOException {
    Path base = Path.of("").toAbsolutePath();
    Path root = null;
    for (Path candidate :
        List.of(
            base.resolve("src/main/java/dev/kpssos/platform/account/shadow"),
            base.resolve("platform-account/src/main/java/dev/kpssos/platform/account/shadow"))) {
      if (Files.isDirectory(candidate)) {
        root = candidate;
        break;
      }
    }
    assertThat(root).as("located the W2-D shadow source package").isNotNull();

    List<String> hits = new ArrayList<>();
    int scanned = 0;
    try (Stream<Path> files = Files.walk(root)) {
      for (Path file : (Iterable<Path>) files.filter(f -> f.toString().endsWith(".java"))::iterator) {
        scanned++;
        String content = Files.readString(file);
        for (String token : FORBIDDEN) {
          if (content.contains(token)) {
            hits.add(file.getFileName() + " :: " + token);
          }
        }
      }
    }
    assertThat(scanned).isGreaterThan(0);
    assertThat(hits).isEmpty();
  }
}
