package dev.kpssos.platform.foundation.health;

import dev.kpssos.platform.foundation.persistence.RuntimeDatabase;
import org.springframework.stereotype.Component;

/** Readiness fails if the runtime database is unreachable. Liveness is unaffected (§DP27). */
@Component
public class DatabaseReadinessCheck implements ReadinessCheck {

  private final RuntimeDatabase database;

  public DatabaseReadinessCheck(RuntimeDatabase database) {
    this.database = database;
  }

  @Override
  public String name() {
    return "database";
  }

  @Override
  public Result check() {
    return database.ping() ? Result.up() : Result.down("unreachable");
  }
}
