package dev.kpssos.platform.knowledgeengine.application.graph;

import java.util.List;

/**
 * Internal control flow of one apply: thrown by an applier (or the verifier) to abandon the op; the service rolls the
 * apply back and returns the typed {@link ParityIncident}. Never escapes {@link GraphApplyService}.
 */
final class ApplyRejected extends RuntimeException {

  private static final long serialVersionUID = 1L;

  final ParityIncidentKind kind;
  final transient List<String> rows;

  ApplyRejected(ParityIncidentKind kind, String detail) {
    this(kind, detail, List.of());
  }

  ApplyRejected(ParityIncidentKind kind, String detail, List<String> rows) {
    super(detail, null, false, false);
    this.kind = kind;
    this.rows = List.copyOf(rows);
  }
}
