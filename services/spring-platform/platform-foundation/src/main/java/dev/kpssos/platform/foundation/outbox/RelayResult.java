package dev.kpssos.platform.foundation.outbox;

/**
 * One bounded drain pass.
 *
 * @param aborted the batch was cut by a {@code requestStop()} (graceful shutdown).
 * @param timedOut the batch was cut by a relay-owned backbone publish timeout (§M9.6 R2F) —
 *     the source transaction still committed its successful prefix + this row's failure
 *     accounting, and every remaining claimed row lock was released.
 */
public record RelayResult(
    int claimed, int published, int alreadyPresent, int failed, boolean aborted, boolean timedOut) {

  public static RelayResult empty() {
    return new RelayResult(0, 0, 0, 0, false, false);
  }

  public boolean madeProgress() {
    return published > 0 || alreadyPresent > 0;
  }
}
