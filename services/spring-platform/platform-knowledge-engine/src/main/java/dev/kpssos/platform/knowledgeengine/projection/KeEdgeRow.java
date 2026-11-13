package dev.kpssos.platform.knowledgeengine.projection;

/**
 * One Knowledge Engine edge row as the graph stores it ({@code edge.from_id}, {@code edge.to_id}, {@code edge.edge_type};
 * ids as lowercase UUID text). Validated by {@link AssessmentDeliveryProjection}, which fails closed on a malformed id.
 */
public record KeEdgeRow(String fromId, String toId, String edgeType) {}
