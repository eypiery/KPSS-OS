/**
 * @fileoverview Transport adapter: the already-parsed ingress lineage
 * (`ctx.lineage`, computed once in `packages/service-core/src/http-server.ts`) as the
 * transport-neutral `StudySessionMutationOptions` the repository stamps its
 * `study.session.changed` events with (W4-A). The repository transaction never sees
 * HTTP headers or a RequestContext. Without a lineage the mutation is its own root.
 */

import type { RequestContext } from "@kpss/service-core";
import type { StudySessionMutationOptions } from "../domain/types.js";

export function mutationOptionsFromRequest(ctx: RequestContext): StudySessionMutationOptions | undefined {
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
