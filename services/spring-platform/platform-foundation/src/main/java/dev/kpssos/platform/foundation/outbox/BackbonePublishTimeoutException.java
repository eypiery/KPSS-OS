package dev.kpssos.platform.foundation.outbox;

/**
 * A backbone publish that exceeded its application-controlled PostgreSQL / socket bound
 * (§M9.6 R2). The relay OWNS this timeout: the SOURCE transaction is still healthy, so the
 * relay records the row's failure accounting and then CUTS the batch — N sequentially hung
 * publishes can never compound to ~N × timeout of held source row locks.
 */
public class BackbonePublishTimeoutException extends RuntimeException {

  private final String eventId;

  public BackbonePublishTimeoutException(String eventId, Throwable cause) {
    super("backbone publish for event " + eventId + " exceeded its bound", cause);
    this.eventId = eventId;
  }

  public String eventId() {
    return eventId;
  }
}
