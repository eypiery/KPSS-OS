package dev.kpssos.platform.foundation.outbox;

/** One bounded drain pass. */
public record RelayResult(
    int claimed, int published, int alreadyPresent, int failed, boolean aborted) {

  public static RelayResult empty() {
    return new RelayResult(0, 0, 0, 0, false);
  }

  public boolean madeProgress() {
    return published > 0 || alreadyPresent > 0;
  }
}
