package dev.kpssos.platform.foundation.worker;

import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

/**
 * The Java-appropriate equivalent of the Node {@code AbortSignal} threaded through the
 * worker runtime: cooperative, observable cancellation. A handler checks
 * {@link #isCancellationRequested()} at its safe cancellation points (§J20) — cancellation
 * is not a forced kill and not a distributed rollback.
 */
public final class CancellationToken {

  private final AtomicBoolean cancelled = new AtomicBoolean(false);
  private final CopyOnWriteArrayList<Runnable> listeners = new CopyOnWriteArrayList<>();

  public static CancellationToken create() {
    return new CancellationToken();
  }

  /** A token that fires when EITHER input fires. */
  public static CancellationToken any(CancellationToken a, CancellationToken b) {
    CancellationToken combined = new CancellationToken();
    Consumer<CancellationToken> wire =
        token -> {
          if (token.isCancellationRequested()) {
            combined.cancel();
          } else {
            token.onCancel(combined::cancel);
          }
        };
    wire.accept(a);
    wire.accept(b);
    return combined;
  }

  public void cancel() {
    if (cancelled.compareAndSet(false, true)) {
      for (Runnable listener : listeners) {
        safeRun(listener);
      }
    }
  }

  public boolean isCancellationRequested() {
    return cancelled.get();
  }

  public void onCancel(Runnable listener) {
    if (cancelled.get()) {
      safeRun(listener);
    } else {
      listeners.add(listener);
    }
  }

  private static void safeRun(Runnable listener) {
    try {
      listener.run();
    } catch (RuntimeException ignored) {
      // a cancellation listener must never break cancellation propagation
    }
  }
}
