// Who did how much of the work. Counts the provider calls that dispatch.mjs logs as "provider.call" events, so the
// routing policy (Claude ≈ 35-45 %, Gemini ≈ 45-55 %, Codex ≈ 5-15 %) can be checked against what actually happened.
import fs from "node:fs";
import { eventsFile } from "./tasks.mjs";
import { forecastUsage, DEFAULT_MIX, SECURITY_HEAVY_MIX } from "./router.mjs";

export function readUsage({ since = null } = {}) {
  const out = {};
  const file = eventsFile();
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      if (!line.includes('"provider.call"')) continue;
      let e;
      try {
        e = JSON.parse(line);
      } catch {
        continue;
      }
      if (e.type !== "provider.call" || (since && e.at < since)) continue;
      const p = (out[e.provider] ??= { calls: 0, ok: 0, failed: 0, byRole: {} });
      p.calls++;
      if (e.ok) {
        p.ok++;
        p.byRole[e.role] = (p.byRole[e.role] ?? 0) + 1;
      } else p.failed++;
    }
  }
  const total = Object.values(out).reduce((a, p) => a + p.ok, 0) || 0;
  const share = Object.fromEntries(Object.entries(out).map(([k, p]) => [k, total ? Math.round((p.ok / total) * 100) : 0]));
  return { total, byProvider: out, share };
}

export { forecastUsage, DEFAULT_MIX, SECURITY_HEAVY_MIX };
