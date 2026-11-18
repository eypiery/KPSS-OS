/**
 * W10-E (WAVE10_EXECUTION_BRIEF §4 "W10-E") — the AI blackhole used by `w10-ai-outage-isolation.test.ts`.
 *
 * A raw TCP listener on 127.0.0.1 that ACCEPTS every connection, reads and discards whatever arrives, and NEVER answers
 * (no status line, no close from its side). It counts accepted connections, so a test can prove that a flow made zero
 * AI connections, and that a planted AI call does hang (the caller waits until its own timeout or the test deadline).
 *
 * Test support only: nothing under a production tree may import this file.
 */

import { createServer, type Server, type Socket } from "node:net";

export interface BlackholeServer {
  /** `http://127.0.0.1:<port>` — the base every AI variable of the test points at. */
  readonly url: string;
  readonly port: number;
  /** Connections accepted since start (or since the last `resetConnections`). */
  connections(): number;
  /** Zeroes the counter (open sockets stay open and silent). */
  resetConnections(): void;
  /** Destroys every held socket and stops listening. */
  close(): Promise<void>;
}

export async function startBlackholeServer(): Promise<BlackholeServer> {
  let accepted = 0;
  const sockets = new Set<Socket>();

  const server: Server = createServer((socket) => {
    accepted += 1;
    sockets.add(socket);
    socket.on("data", () => {
      // swallow the request bytes; never write a response
    });
    socket.on("error", () => {
      // a caller aborting its request resets the socket; that is expected
    });
    socket.on("close", () => {
      sockets.delete(socket);
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("blackhole server has no TCP address");
  }
  const port = address.port;

  return {
    url: `http://127.0.0.1:${port}`,
    port,
    connections: () => accepted,
    resetConnections: () => {
      accepted = 0;
    },
    close: async () => {
      for (const socket of sockets) socket.destroy();
      sockets.clear();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
