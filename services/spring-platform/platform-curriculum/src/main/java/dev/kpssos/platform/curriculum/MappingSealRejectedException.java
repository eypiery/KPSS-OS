package dev.kpssos.platform.curriculum;

import java.util.List;

/**
 * Sealing a mapping (making it effective) was refused because it did not validate. Carries EVERY
 * violation found, in deterministic order, so a reviewer sees the whole picture at once.
 */
public final class MappingSealRejectedException extends RuntimeException {

  private final List<String> violations;

  public MappingSealRejectedException(List<String> violations) {
    super("mapping cannot be sealed: " + String.join("; ", violations));
    this.violations = List.copyOf(violations);
  }

  public List<String> violations() {
    return violations;
  }
}
