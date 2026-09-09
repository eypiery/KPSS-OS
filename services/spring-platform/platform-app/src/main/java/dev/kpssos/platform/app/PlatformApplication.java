package dev.kpssos.platform.app;

import dev.kpssos.platform.account.AccountLifecycleModule;
import dev.kpssos.platform.foundation.FoundationModule;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Import;

/**
 * The KPSS-OS Spring modular-monolith entry point (MIGRATION_ROADMAP §M9.6 / §M12 / §M28).
 *
 * <p>It imports the technical {@link FoundationModule} and the first business bounded
 * context, {@link AccountLifecycleModule} (Wave 2 W2-B) — a sibling JAR module in the SAME
 * monolith with its own {@code @Configuration}, its own logical schema
 * ({@code account_lifecycle}), its own non-privileged DB role and its own datastore
 * boundary. The Account Lifecycle beans are gated on
 * {@code kpss.platform.account.datasource.jdbc-url}; absent = a foundation-only process.
 * No cross-context table reference.
 *
 * <p>This application remains NON-AUTHORITATIVE. It owns no production writer, migrates no
 * business data, routes no traffic away from the current Node owners and performs no
 * cutover.
 */
@SpringBootApplication
@Import({FoundationModule.class, AccountLifecycleModule.class})
public class PlatformApplication {

  public static void main(String[] args) {
    SpringApplication.run(PlatformApplication.class, args);
  }
}
