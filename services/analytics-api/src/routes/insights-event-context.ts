/**
 * @fileoverview Transport adapter (W4-N): the already-parsed ingress lineage (`ctx.lineage`, computed once in
 * `packages/service-core/src/http-server.ts`) as the transport-neutral `InsightMutationOptions` the repository stamps
 * its `insight.changed` events with. Mirrors the Exams `routes/exams-event-context.ts`. The repository
 * transaction never sees HTTP headers or a RequestContext. Without a lineage the write is its own root.
 */

import type { RequestContext } from "@kpss/service-core";
import type { InsightMutationOptions } from "../domain/types.js";

export function mutationOptionsFromRequest(ctx: RequestContext): InsightMutationOptions | undefined {
  return ctx.lineage
    ? {
        eventContext: {
          correlationId: ctx.lineage.correlationId,
          causationId: ctx.lineage.causationId,
          traceparent: ctx.lineage.traceparent,
          tracestate: ctx.lineage.tracestate,
        },
      }
    : undefined;
}
