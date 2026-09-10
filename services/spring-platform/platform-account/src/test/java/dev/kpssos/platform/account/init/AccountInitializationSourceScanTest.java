package dev.kpssos.platform.account.init;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * A literal-string scan of the committed W2-C {@code src/main} sources: no weaker
 * standing-mutation path (only the reused {@code bootstrap_active_standing}), no
 * {@code service_role} / Supabase SDK coupling, no {@code auth.users} access.
 */
class AccountInitializationSourceScanTest {

  private static final List<String> FORBIDDEN =
      List.of(
          "apply_standing_transition", // the backfill never imports lifecycle transitions
          "auth.users",
          "SERVICE_ROLE",
          "service_role_key",
          "createAdminClient",
          "SupabaseClient");

  @Test
  void w2cMainSourcesUseOnlyTheSanctionedBaselinePrimitive() throws IOException {
    Path base = Path.of("").toAbsolutePath();
    Path root = null;
    for (Path candidate :
        List.of(
            base.resolve("src/main/java/dev/kpssos/platform/account/init"),
            base.resolve("platform-account/src/main/java/dev/kpssos/platform/account/init"))) {
      if (Files.isDirectory(candidate)) {
        root = candidate;
        break;
      }
    }
    assertThat(root).as("located the W2-C source package").isNotNull();

    List<String> hits = new ArrayList<>();
    try (Stream<Path> files = Files.walk(root)) {
      for (Path file : (Iterable<Path>) files.filter(f -> f.toString().endsWith(".java"))::iterator) {
        String content = Files.readString(file);
        for (String token : FORBIDDEN) {
          if (content.contains(token)) {
            hits.add(file.getFileName() + " :: " + token);
          }
        }
      }
    }
    assertThat(hits).isEmpty();
  }
}
