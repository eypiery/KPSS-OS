/**
 * W10-T test support — a deduplicating FAKE owner Command over real HTTP (WAVE10 §4 W10-T tests).
 *
 * Stands in for an owner's internal Command route: it records every POST (path, workload headers, body) and commits
 * each `operationId` AT MOST ONCE (a repeated `operationId` answers 200 without a second effect), exactly the owner-side
 * idempotency the gateway's single retry relies on. Each request consumes the next scripted behaviour:
 *  - `ok`               commit (if new) and answer 200;
 *  - `{ status }`       answer that status without committing;
 *  - `commit-then-hang` commit (if new) and never answer (the client's deadline fires: an AMBIGUOUS outcome);
 *  - `hang`             never answer and commit nothing.
 * When the script is exhausted every request is `ok`. Synthetic data only; never imported by production code.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type FakeOwnerBehaviour = "ok" | "commit-then-hang" | "hang" | { readonly status: number };

export interface FakeOwnerRequest {
  readonly method: string;
  readonly path: string;
  readonly caller: string | undefined;
  readonly hasServiceAuth: boolean;
  readonly hasAuthorization: boolean;
  readonly body: Record<string, unknown> | null;
}

export interface FakeOwnerCommand {
  readonly baseUrl: string;
  /** Every request received, in order. */
  readonly requests: FakeOwnerRequest[];
  /** Queues behaviours for the next requests. */
  script(...behaviours: FakeOwnerBehaviour[]): void;
  /** Every committed effect, in commit order (one entry per distinct `operationId`). */
  committed(): readonly string[];
  /** How many times a request carrying `operationId` arrived. */
  attempts(operationId: string): number;
  reset(): void;
  close(): Promise<void>;
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function startFakeOwnerCommand(): Promise<FakeOwnerCommand> {
  const requests: FakeOwnerRequest[] = [];
  const committedIds: string[] = [];
  const queue: FakeOwnerBehaviour[] = [];
  const hanging = new Set<ServerResponse>();

  const server: Server = createServer((req, res) => {
    void (async () => {
      const body = await readBody(req);
      const header = (name: string): string | undefined => {
        const v = req.headers[name];
        return Array.isArray(v) ? v[0] : v;
      };
      requests.push({
        method: req.method ?? "",
        path: (req.url ?? "").split("?")[0] ?? "",
        caller: header("x-service-caller"),
        hasServiceAuth: typeof header("x-service-auth") === "string",
        hasAuthorization: typeof header("authorization") === "string",
        body,
      });
      const behaviour = queue.shift() ?? "ok";
      const operationId = typeof body?.operationId === "string" ? body.operationId : null;
      const commit = (): void => {
        if (operationId !== null && !committedIds.includes(operationId)) committedIds.push(operationId);
      };
      if (behaviour === "hang" || behaviour === "commit-then-hang") {
        if (behaviour === "commit-then-hang") commit();
        hanging.add(res);
        return;
      }
      if (behaviour === "ok") {
        commit();
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ status: "committed" }));
        return;
      }
      res.writeHead(behaviour.status, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "refused" }));
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    requests,
    script(...behaviours) {
      queue.push(...behaviours);
    },
    committed() {
      return [...committedIds];
    },
    attempts(operationId) {
      return requests.filter((r) => r.body?.operationId === operationId).length;
    },
    reset() {
      requests.length = 0;
      committedIds.length = 0;
      queue.length = 0;
      for (const res of hanging) res.destroy();
      hanging.clear();
    },
    async close() {
      for (const res of hanging) res.destroy();
      hanging.clear();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
