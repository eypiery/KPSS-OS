package dev.kpssos.platform.knowledgeengine.shadow;

/**
 * The shadow stream cannot be opened: a backfill run is in progress, no backfill run has completed, or the latest
 * completed backfill watermark is below the applied sequence (a rebase may never move back). Nothing was written.
 */
public final class KeShadowNotReadyException extends RuntimeException {

  public KeShadowNotReadyException(String message, Throwable cause) {
    super(message, cause);
  }
}
