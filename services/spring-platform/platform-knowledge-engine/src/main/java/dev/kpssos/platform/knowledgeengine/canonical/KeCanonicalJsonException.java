package dev.kpssos.platform.knowledgeengine.canonical;

import java.util.Objects;

/**
 * Thrown for every input that has no RFC 8785 canonical form under the T4 rules (fail closed). Mirrors the TypeScript
 * {@code KeCanonicalJsonError}: a stable {@link #code()} plus a JSON-pointer-like {@link #at()} location ({@code ""} =
 * the root). The message never carries more than the defect description, so it is safe to log.
 */
public final class KeCanonicalJsonException extends IllegalArgumentException {

  private static final long serialVersionUID = 1L;

  private final KeCanonicalJsonRejection code;
  private final String at;

  public KeCanonicalJsonException(KeCanonicalJsonRejection code, String at, String detail) {
    super(Objects.requireNonNull(code, "code") + " at " + (at == null || at.isEmpty() ? "<root>" : at) + ": " + detail);
    this.code = code;
    this.at = at == null ? "" : at;
  }

  /** The stable rejection code. */
  public KeCanonicalJsonRejection code() {
    return code;
  }

  /** JSON-pointer-like location of the defect ({@code ""} = the root). */
  public String at() {
    return at;
  }
}
