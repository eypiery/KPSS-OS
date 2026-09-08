package dev.kpssos.platform.app;

import dev.kpssos.platform.foundation.FoundationModule;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Import;

/**
 * The KPSS-OS Spring modular-monolith entry point (MIGRATION_ROADMAP §M9.6).
 *
 * <p>Wave 1 skeleton: it imports the technical {@link FoundationModule} and registers
 * <b>no business context</b>. A future bounded context is added as a sibling package
 * {@code dev.kpssos.platform.<context>} with its own {@code @Import}-ed module class,
 * its own logical schema, its own DB role and its own outbox — never a cross-context
 * table reference.
 *
 * <p>This application is NON-AUTHORITATIVE. It owns no writer, migrates no business
 * data and performs no traffic cutover.
 */
@SpringBootApplication
@Import(FoundationModule.class)
public class PlatformApplication {

  public static void main(String[] args) {
    SpringApplication.run(PlatformApplication.class, args);
  }
}
