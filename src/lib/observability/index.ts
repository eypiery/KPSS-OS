/**
 * @fileoverview Observability seam for the Node BFF.
 *
 * Wave 0 scope: synchronous request lineage (correlation / causation / W3C
 * trace context) on the BFF -> edge-client path. Metrics, exporters and the
 * OTel SDK wiring are later waves and are intentionally absent here.
 */

export * from "./request-lineage";
export * from "./red-metrics";
