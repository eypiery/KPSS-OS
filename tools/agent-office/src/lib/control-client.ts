// Browser side of the control plane. The token comes from GET /api/control, which only a same-origin page can
// read; every action is a POST with a fixed JSON body — the UI has no way to send a command, a path or an argument.
import { CONTROL_HEADER_TOKEN, ControlResponseSchema, type ControlAction, type ControlResponse } from "../../shared/control";

let token: string | null = null;

async function fetchToken(): Promise<string | null> {
  const r = await fetch("/api/control", { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!r.ok) return null;
  const j = (await r.json()) as { token?: unknown };
  return typeof j.token === "string" ? j.token : null;
}

export type ControlBody = { confirm: true; acknowledgeBlocker?: true } | Record<string, never>;

export async function sendControl(action: ControlAction, body: ControlBody): Promise<ControlResponse> {
  for (let attempt = 0; attempt < 2; attempt++) {
    token ??= await fetchToken();
    if (!token) break;
    const r = await fetch(`/api/control/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", [CONTROL_HEADER_TOKEN]: token },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const j = (await r.json().catch(() => null)) as unknown;
    const parsed = ControlResponseSchema.safeParse(j);
    if (parsed.success) return parsed.data;
    // a bridge restart issues a new token; a token refusal ran nothing, so one refresh-and-retry is safe
    if (r.status === 403 && attempt === 0) {
      token = null;
      continue;
    }
    const error = (j as { error?: unknown } | null)?.error;
    return { accepted: false, action, code: null, headline: `HTTP ${r.status}`, message: typeof error === "string" ? error : "The bridge refused the request." };
  }
  return { accepted: false, action, code: "CONTROL_UNAVAILABLE", headline: "CONTROL UNAVAILABLE", message: "The bridge did not provide a control token." };
}
