package dev.kpssos.platform.app.bootstrap;

/**
 * The local bootstrap was asked to run where it must not: an environment that is not on the strict non-production
 * allowlist ({@code NonProductionEnvironments}) — production, staging, a typo or a blank value. Raised BEFORE anything is
 * read or written.
 */
public final class LocalBootstrapRefusedException extends RuntimeException {

  public LocalBootstrapRefusedException(String message) {
    super(message);
  }
}
