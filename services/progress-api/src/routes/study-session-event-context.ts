/**
 * @fileoverview Transport adapter: the already-parsed ingress lineage
 * (`ctx.lineage`, computed once in `packages/service-core/src/http-server.ts`) as the
 * transport-neutral `StudySessionMutationOptions` the repository stamps its
 * `study.session.changed` events with (W4-A). The repository transaction never sees
 * HTTP headers or a RequestContext. Without a lineage the mutation is its own root.
 */

import type { CausalWriteRecorder } from "@kpss/contracts";
import type { RequestContext } from "@kpss/service-core";
import type { StudySessionMutationOptions } from "../domain/types.js";

/**
 * W4-R: a route that reports its write's causal position passes its per-request `causal` recorder; the options then
 * always exist (the lineage stays optional), otherwise the result is exactly the lineage-only bag as before.
 */
export function mutationOptionsFromRequest(ctx: RequestContext, causal?: CausalWriteRecorder): StudySessionMutationOptions | undefined {
  const lineage = ctx.lineage
    ? {
        eventContext: {
          correlationId: ctx.lineage.correlationId,
          causationId: ctx.lineage.causationId,
          traceparent: ctx.lineage.traceparent,
          tracestate: ctx.lineage.tracestate,
        },
      }
    : undefined;
  if (causal === undefined) return lineage;
  return { ...lineage, causal };
}
