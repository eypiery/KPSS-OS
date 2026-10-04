/**
 * @fileoverview Test-only loopback owner for the W4-D source-client tests. The clients use REAL `fetch` networking against
 * this real `node:http` server on 127.0.0.1 — no Spring, no provider, no mocked fetch. Every request is recorded so tests
 * can assert exactly what crossed the wire (method, path, query, headers, body).
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface RecordedRequest {
  readonly method: string;
  readonly url: string;
  readonly path: string;
  readonly query: URLSearchParams;
  /** Header names are lower-cased by Node. */
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  readonly body: string;
}

export type Handler = (req: IncomingMessage, res: ServerResponse, nth: number) => void | Promise<void>;

export interface TestOwner {
  readonly baseUrl: string;
  readonly requests: RecordedRequest[];
  close(): Promise<void>;
}

export async function startTestOwner(handler: Handler): Promise<TestOwner> {
  const requests: RecordedRequest[] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const parsed = new URL(req.url ?? "/", "http://placeholder.invalid");
      requests.push({
        method: req.method ?? "",
        url: req.url ?? "",
        path: parsed.pathname,
        query: parsed.searchParams,
        headers: { ...req.headers },
        body: Buffer.concat(chunks).toString("utf8"),
      });
      void Promise.resolve(handler(req, res, requests.length)).catch(() => {
        res.destroy();
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(body));
}

export function raw(res: ServerResponse, status: number, body: string | Buffer, contentType = "application/json"): void {
  res.writeHead(status, { "content-type": contentType });
  res.end(body);
}
