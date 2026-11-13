package dev.kpssos.platform.knowledgeengine.publication;

import java.util.Objects;

/** A baseline publication that cannot be recorded faithfully; the caller rolls its unit back and reports (fail closed). */
public final class BaselinePublicationException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  /** Why the baseline of one artifact was refused. */
  public enum Reason {
    /** A published artifact has no buildable, contract-valid published body. */
    UNPUBLISHABLE_ARTIFACT,
    /** A ContentVersion with the deterministic id (or its sequence) exists with different identity or hash. */
    CONFLICTING_CONTENT_VERSION,
    /** A legacy map row with the same ref exists with different content. */
    CONFLICTING_MAP_ROW
  }

  private final Reason reason;

  public BaselinePublicationException(Reason reason, String detail) {
    super(Objects.requireNonNull(reason, "reason") + ": " + detail);
    this.reason = reason;
  }

  public Reason reason() {
    return reason;
  }
}
