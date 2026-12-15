import { createServiceAuthHeaders } from "@kpss/service-core";

export function buildHeaders(credential: string): Record<string, string> {
  return createServiceAuthHeaders({ callerId: "fake-caller", credential });
}
