/**
 * @fileoverview Lightweight, typed Node.js HTTP server wrapper with router, middleware, and graceful shutdown.
 */

import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { URL } from "node:url";
import { ServiceError, isServiceError, type AuthUserClaims, HEADER_REQUEST_ID } from "@kpss/contracts";
import { resolveRequestId, attachRequestId } from "./request-id.js";
import { createLogger, type StructuredLogger } from "./logging.js";

export interface RequestContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  pathname: string;
  query: Record<string, string>;
  method: string;
  requestId: string;
  logger: StructuredLogger;
  user?: AuthUserClaims | null;
  body?: unknown;
}

export type RouteHandler = (ctx: RequestContext) => Promise<void | Response | unknown> | void | Response | unknown;
export type Middleware = (ctx: RequestContext, next: () => Promise<void>) => Promise<void>;

export class HttpServer {
  private readonly server: Server;
  private readonly routes: Map<string, RouteHandler> = new Map();
  private readonly middlewares: Middleware[] = [];
  private readonly serviceName: string;
  private readonly baseLogger: StructuredLogger;
  private isShuttingDown = false;

  constructor(options: { serviceName: string; logger?: StructuredLogger }) {
    this.serviceName = options.serviceName;
    this.baseLogger = options.logger ?? createLogger(options.serviceName);

    this.server = createServer((req, res) => {
      void this.handleRequest(req, res);
    });
  }

  public use(middleware: Middleware): this {
    this.middlewares.push(middleware);
    return this;
  }

  public get(path: string, handler: RouteHandler): this {
    this.routes.set(`GET ${path}`, handler);
    return this;
  }

  public post(path: string, handler: RouteHandler): this {
    this.routes.set(`POST ${path}`, handler);
    return this;
  }

  public put(path: string, handler: RouteHandler): this {
    this.routes.set(`PUT ${path}`, handler);
    return this;
  }

  public delete(path: string, handler: RouteHandler): this {
    this.routes.set(`DELETE ${path}`, handler);
    return this;
  }

  private async parseBody(req: IncomingMessage): Promise<unknown> {
    const contentType = req.headers["content-type"] ?? "";
    if (!contentType.includes("application/json")) {
      return undefined;
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    }

    const raw = Buffer.concat(chunks).toString("utf-8");
    if (!raw || raw.trim().length === 0) return undefined;

    try {
      return JSON.parse(raw);
    } catch {
      throw new ServiceError({
        code: "BAD_REQUEST",
        message: "Malformed JSON payload",
        statusCode: 400,
      });
    }
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const requestId = resolveRequestId(req.headers[HEADER_REQUEST_ID]);
    attachRequestId(res.getHeaders() as Record<string, string>, requestId);
    res.setHeader(HEADER_REQUEST_ID, requestId);

    if (this.isShuttingDown) {
      res.statusCode = 503;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Service is shutting down" }));
      return;
    }

    const reqUrl = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const pathname = reqUrl.pathname;
    const query: Record<string, string> = {};
    reqUrl.searchParams.forEach((val, key) => {
      query[key] = val;
    });

    const logger = this.baseLogger.child({ requestId, path: pathname, method: req.method });

    let body: unknown;
    try {
      body = await this.parseBody(req);
    } catch (err) {
      this.sendError(res, err, requestId);
      return;
    }

    const ctx: RequestContext = {
      req,
      res,
      url: reqUrl,
      pathname,
      query,
      method: req.method ?? "GET",
      requestId,
      logger,
      body,
    };

    const routeKey = `${ctx.method} ${pathname}`;
    const handler = this.routes.get(routeKey);

    // Build middleware execution chain
    let index = -1;
    const dispatch = async (i: number): Promise<void> => {
      if (i <= index) throw new Error("next() called multiple times");
      index = i;
      if (i < this.middlewares.length) {
        await this.middlewares[i](ctx, () => dispatch(i + 1));
      } else if (handler) {
        const result = await handler(ctx);
        if (result !== undefined && !res.writableEnded) {
          res.setHeader("Content-Type", "application/json");
          res.statusCode = 200;
          res.end(JSON.stringify(result));
        }
      } else {
        throw new ServiceError({
          code: "NOT_FOUND",
          message: `Cannot ${ctx.method} ${pathname}`,
          statusCode: 404,
          requestId,
        });
      }
    };

    try {
      await dispatch(0);
    } catch (err) {
      this.sendError(res, err, requestId);
    }
  }

  private sendError(res: ServerResponse, err: unknown, requestId: string): void {
    if (res.writableEnded) return;

    if (isServiceError(err)) {
      res.statusCode = err.statusCode;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(err.toJSON()));
      return;
    }

    const fallback = new ServiceError({
      code: "INTERNAL_ERROR",
      message: err instanceof Error ? err.message : "Internal server error",
      statusCode: 500,
      requestId,
      isOperational: false,
    });

    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(fallback.toJSON()));
  }

  public listen(port: number, host = "0.0.0.0"): Promise<{ port: number; host: string }> {
    return new Promise((resolve, reject) => {
      this.server.listen(port, host, () => {
        const addr = this.server.address();
        const actualPort = typeof addr === "object" && addr ? addr.port : port;
        this.baseLogger.info("service_started", { port: actualPort, host });
        resolve({ port: actualPort, host });
      });
      this.server.once("error", reject);
    });
  }

  public close(): Promise<void> {
    this.isShuttingDown = true;
    return new Promise((resolve, reject) => {
      this.server.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  public registerGracefulShutdown(): void {
    const shutdownHandler = async (signal: string) => {
      this.baseLogger.info("service_shutdown_received", { signal });
      try {
        await this.close();
        this.baseLogger.info("service_shutdown_complete");
        process.exit(0);
      } catch (err) {
        this.baseLogger.error("service_shutdown_error", err);
        process.exit(1);
      }
    };

    process.once("SIGTERM", () => void shutdownHandler("SIGTERM"));
    process.once("SIGINT", () => void shutdownHandler("SIGINT"));
  }

  public getNodeServer(): Server {
    return this.server;
  }
}
