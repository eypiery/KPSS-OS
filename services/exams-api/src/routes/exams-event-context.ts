/**
 * @fileoverview Transport adapter (W4-M): the already-parsed ingress lineage (`ctx.lineage`, computed once in
 * `packages/service-core/src/http-server.ts`) as the transport-neutral `ExamsMutationOptions` the repository stamps
 * its `assessment.exam.changed` events with. Mirrors the Planner `routes/planner-event-context.ts`. The repository
 * transaction never sees HTTP headers or a RequestContext. Without a lineage the write is its own root.
 */

import type { RequestContext } from "@kpss/service-core";
import type { ExamsMutationOptions } from "../domain/types.js";

export function mutationOptionsFromRequest(ctx: RequestContext): ExamsMutationOptions | undefined {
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
