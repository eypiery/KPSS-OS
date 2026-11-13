package dev.kpssos.platform.knowledgeengine.application.graph;

import dev.kpssos.contracts.generated.KeAuthoringOp;
import java.util.List;
import java.util.Objects;

/**
 * A typed parity incident of one fact (see {@link ParityIncidentKind}): which fact, why, and — for an effect mismatch —
 * the row identities ({@code <table>\u0000<canonical key>}) that differ. Carries keys and codes only, never row values or
 * bodies, so it can be persisted and logged (the {@code parity_incident} table is W5-H's).
 */
public record ParityIncident(ParityIncidentKind kind, KeAuthoringOp op, long sequence, String eventId, String detail, List<String> rows) {
  public ParityIncident {
    Objects.requireNonNull(kind, "kind");
    Objects.requireNonNull(detail, "detail");
    rows = rows == null ? List.of() : List.copyOf(rows);
  }
}
