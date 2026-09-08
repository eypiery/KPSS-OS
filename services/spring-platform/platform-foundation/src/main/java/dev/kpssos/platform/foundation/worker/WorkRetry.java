package dev.kpssos.platform.foundation.worker;

/**
 * Deterministic, bounded retry backoff (§J9). No numbers are locked by the architecture;
 * these are the reusable defaults. No jitter — deterministic tests stay possible. Never
 * produces a negative / NaN / infinite / &gt; 24h delay (§J31 "infinite retry").
 */
public final class WorkRetry {

  public static final long BASE_MS = 1_000L;
  public static final double FACTOR = 2.0;
  public static final long MAX_SINGLE_DELAY_MS = 300_000L;
  public static final long ABSOLUTE_CEILING_MS = 86_400_000L; // 24h

  public static final int DEFAULT_MAX_ATTEMPTS = 5;
  public static final int MIN_MAX_ATTEMPTS = 1;
  public static final int MAX_MAX_ATTEMPTS = 100;

  private WorkRetry() {}

  /** Backoff before the NEXT attempt after {@code failedAttempts} failures (1-based: 1 -> BASE_MS). */
  public static long computeDelayMs(int failedAttempts) {
    int n = Math.max(1, failedAttempts);
    double raw = BASE_MS * Math.pow(FACTOR, n - 1.0);
    long bounded = (long) Math.min(MAX_SINGLE_DELAY_MS, Math.max(0.0, Math.round(raw)));
    return Math.min(ABSOLUTE_CEILING_MS, bounded);
  }

  public static int clampMaxAttempts(Integer requested) {
    if (requested == null) {
      return DEFAULT_MAX_ATTEMPTS;
    }
    return Math.min(MAX_MAX_ATTEMPTS, Math.max(MIN_MAX_ATTEMPTS, requested));
  }
}
