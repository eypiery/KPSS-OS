import "server-only";

import { createServiceAuthHeaders } from "@kpss/service-core";

export const CORE_SERVICE_CALLER_ID = "core";

/** Server-only Core/BFF workload headers for one callee-specific credential. */
export function createCoreServiceAuthHeaders(
  credential: string | undefined,
  headers: Readonly<Record<string, string>> = {},
): Record<string, string> {
  return createServiceAuthHeaders(
    { callerId: CORE_SERVICE_CALLER_ID, credential },
    headers,
  );
}
