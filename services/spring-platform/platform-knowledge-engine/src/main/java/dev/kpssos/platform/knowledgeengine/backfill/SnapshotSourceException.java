package dev.kpssos.platform.knowledgeengine.backfill;

import dev.kpssos.contracts.generated.KeAuthoringSnapshotFailureCode;
import java.util.Objects;

/** A typed snapshot failure ({@code KeAuthoringSnapshotFailureCode}): {@code SNAPSHOT_STALE} or {@code INVALID_CURSOR}. */
public final class SnapshotSourceException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  private final transient KeAuthoringSnapshotFailureCode code;

  public SnapshotSourceException(KeAuthoringSnapshotFailureCode code, String detail) {
    super(Objects.requireNonNull(code, "code").wireValue() + ": " + detail);
    this.code = code;
  }

  public KeAuthoringSnapshotFailureCode code() {
    return code;
  }
}
