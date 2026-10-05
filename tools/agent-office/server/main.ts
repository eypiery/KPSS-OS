// Entry point: `DATA_SOURCE=demo|local tsx server/main.ts`.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigError, LOOPBACK_HOST, loadConfig } from "./config";
import { createOfficeServer } from "./http";
import { DemoAdapter } from "./adapters/demo";
import { LocalAdapter } from "./adapters/local";
import type { OrchestratorAdapter } from "./adapter";
import { demoControlPlane, localControlPlane } from "./control/factory";
import { newControlToken } from "./control/guard";
import type { ControlPlane } from "./control/plane";

const here = path.dirname(fileURLToPath(import.meta.url));

async function main(): Promise<void> {
  let cfg;
  try {
    cfg = loadConfig();
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error(`[agent-office] ${e.message}`);
      process.exit(2);
    }
    throw e;
  }

  const demo = cfg.dataSource === "demo" ? new DemoAdapter({ speed: cfg.demoSpeed, maxEvents: cfg.maxEvents }) : null;
  const local = cfg.dataSource === "local" ? new LocalAdapter({ root: cfg.orchestrationRoot!, pollMs: cfg.pollMs, maxEvents: cfg.maxEvents }) : null;
  const adapter: OrchestratorAdapter = (demo ?? local)!;
  await adapter.start();

  // READ PATH above; CONTROL PATH (optional, separate module) below
  let control: ControlPlane | null = null;
  if (cfg.control === "on") {
    control = demo
      ? demoControlPlane(demo)
      : localControlPlane({
          orchestrationRoot: cfg.orchestrationRoot!,
          getSnapshot: () => adapter.getSnapshot(),
          onFinished: () => void local!.refresh(),
          auditFile: path.resolve(here, "..", ".local", "control-audit.jsonl"),
        });
  }

  const server = createOfficeServer({ adapter, port: cfg.port, distDir: path.resolve(here, "..", "dist"), control, controlToken: newControlToken() });
  server.on("error", (e: NodeJS.ErrnoException) => {
    console.error(`[agent-office] cannot listen on ${LOOPBACK_HOST}:${cfg.port}: ${e.code ?? e.message}`);
    process.exit(1);
  });
  server.listen(cfg.port, LOOPBACK_HOST, () => {
    const snap = adapter.getSnapshot();
    const ctl = !control ? "read-only (control off)" : demo ? "DEMO control (nothing is executed)" : control.available ? "control: CONTINUE / GRACEFUL STOP / STATUS via the canonical npm scripts" : "control unavailable";
    console.log(`[agent-office] ${cfg.dataSource.toUpperCase()} mode · ${ctl} · http://${LOOPBACK_HOST}:${cfg.port}`);
    if (control && !control.available) console.log(`[agent-office] ${control.state().reason}`);
    if (cfg.dataSource === "local") console.log(`[agent-office] source ${snap.source.label}: ${snap.source.state}${snap.source.diagnostics.length ? ` — ${snap.source.diagnostics.join("; ")}` : ""}`);
  });

  const shutdown = () => {
    void adapter.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

void main();
