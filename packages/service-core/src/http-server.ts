/**
 * @fileoverview Lightweight, typed Node.js HTTP server wrapper with router, middleware, and graceful shutdown.
 */

import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { URL } from "node:url";
import {
  ServiceError,
  isServiceError,
  type AuthUserClaims,
  HEADER_REQUEST_ID,
  HEADER_CORRELATION_ID,
  HEADER_CAUSATION_ID,
  HEADER_TRACEPARENT,
  HEADER_TRACESTATE,
  sanitizeCorrelationId,
  sanitizeCausationId,
  parseTraceparent,
  formatTraceparent,
  sanitizeTracestate,
} from "@kpss/contracts";
import { resolveRequestId, attachRequestId } from "./request-id.js";
import { createLogger, type StructuredLogger } from "./logging.js";

/**
 * Inbound synchronous request lineage (W0-C2), tolerant of absence. Malformed
 * inbound values are dropped, never forwarded. An old caller that sends none of
 * these headers still gets a valid context: `correlationId` falls back to the
 * request id (the request is its own root), the rest are null.
 */
export interface InboundLineage {
  correlationId: string;
  causationId: string | null;
  traceparent: string | null;
  tracestate: string | null;
}

export interface RequestContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  pathname: string;
  routeTemplate?: string;
  query: Record<string, string>;
  params: Record<string, string>;
  method: string;
  requestId: string;
  /** Always populated by {@link HttpServer} for a real request; optional so
   *  hand-built test contexts and old call sites keep compiling. */
  lineage?: InboundLineage;
  logger: StructuredLogger;
  user?: AuthUserClaims | null;
  body?: unknown;
}

export type RouteHandler = (ctx: RequestContext) => Promise<void | Response | unknown> | void | Response | unknown;
export type Middleware = (ctx: RequestContext, next: () => Promise<void>) => Promise<void>;

interface RegisteredRoute {
  method: string;
  path: string;
  regex: RegExp;
  paramNames: string[];
  handler: RouteHandler;
}

export class HttpServer {
  private readonly server: Server;
  private readonly routes: Map<string, RouteHandler> = new Map();
  private readonly routeList: RegisteredRoute[] = [];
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

  private registerRoute(method: string, path: string, handler: RouteHandler): void {
    const paramNames: string[] = [];
    const regexPattern = path
      .replace(/:([a-zA-Z0-9_]+)/g, (_, name) => {
        paramNames.push(name);
        return "([^/]+)";
      })
      .replace(/\//g, "\\/");

    const regex = new RegExp(`^${regexPattern}$`);
    this.routeList.push({ method, path, regex, paramNames, handler });
    this.routes.set(`${method} ${path}`, handler);
  }

  public get(path: string, handler: RouteHandler): this {
    this.registerRoute("GET", path, handler);
    return this;
  }

  public post(path: string, handler: RouteHandler): this {
    this.registerRoute("POST", path, handler);
    return this;
  }

  public put(path: string, handler: RouteHandler): this {
    this.registerRoute("PUT", path, handler);
    return this;
  }

  public patch(path: string, handler: RouteHandler): this {
    this.registerRoute("PATCH", path, handler);
    return this;
  }

  public delete(path: string, handler: RouteHandler): this {
    this.registerRoute("DELETE", path, handler);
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

    // W0-C2 — read (never blindly forward) the inbound lineage headers.
    const inboundTraceparent = parseTraceparent(req.headers[HEADER_TRACEPARENT]);
    const lineage: InboundLineage = {
      correlationId: sanitizeCorrelationId(req.headers[HEADER_CORRELATION_ID]) ?? requestId,
      causationId: sanitizeCausationId(req.headers[HEADER_CAUSATION_ID]),
      traceparent: inboundTraceparent ? formatTraceparent(inboundTraceparent) : null,
      tracestate: sanitizeTracestate(req.headers[HEADER_TRACESTATE]),
    };
    res.setHeader(HEADER_CORRELATION_ID, lineage.correlationId);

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

    const logger = this.baseLogger.child({
      requestId,
      correlationId: lineage.correlationId,
      ...(lineage.causationId ? { causationId: lineage.causationId } : {}),
      path: pathname,
      method: req.method,
    });

    let body: unknown;
    try {
      body = await this.parseBody(req);
    } catch (err) {
      this.sendError(res, err, requestId);
      return;
    }

    const params: Record<string, string> = {};
    let matchedRouteTemplate: string | undefined;
    let matchedHandler: RouteHandler | undefined = this.routes.get(`${req.method ?? "GET"} ${pathname}`);
    if (matchedHandler) {
      matchedRouteTemplate = pathname;
    } else {
      const method = req.method ?? "GET";
      for (const route of this.routeList) {
        if (route.method === method) {
          const match = pathname.match(route.regex);
          if (match) {
            matchedHandler = route.handler;
            matchedRouteTemplate = route.path;
            route.paramNames.forEach((name, i) => {
              params[name] = decodeURIComponent(match[i + 1]);
            });
            break;
          }
        }
      }
    }

    const ctx: RequestContext = {
      req,
      res,
      url: reqUrl,
      pathname,
      routeTemplate: matchedRouteTemplate,
      query,
      params,
      method: req.method ?? "GET",
      requestId,
      lineage,
      logger,
      body,
    };

    // Build middleware execution chain
    let index = -1;
    const dispatch = async (i: number): Promise<void> => {
      if (i <= index) throw new Error("next() called multiple times");
      index = i;

      if (i < this.middlewares.length) {
        const middleware = this.middlewares[i];
        await middleware(ctx, () => dispatch(i + 1));
      } else if (matchedHandler) {
        const result = await matchedHandler(ctx);
        if (!res.writableEnded) {
          if (result instanceof Response) {
            res.statusCode = result.status;
            result.headers.forEach((val, key) => res.setHeader(key, val));
            const responseText = await result.text();
            res.end(responseText);
          } else if (result !== undefined) {
            res.statusCode = res.statusCode || 200;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify(result));
          } else if (res.statusCode === 200 && !res.getHeader("Content-Type")) {
            res.end();
          }
        }
      } else {
        throw new ServiceError({
          code: "NOT_FOUND",
          message: `Route not found: ${ctx.method} ${pathname}`,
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

    const unhandledError = new ServiceError({
      code: "INTERNAL_ERROR",
      message: err instanceof Error ? err.message : "Internal server error",
      statusCode: 500,
      requestId,
    });

    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(unhandledError.toJSON()));
  }

  public async listen(port: number, host = "0.0.0.0"): Promise<{ port: number; host: string }> {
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

  public registerGracefulShutdown(): void {
    const shutdown = async (signal: string) => {
      this.baseLogger.info("service_shutting_down", { signal });
      await this.close();
      process.exit(0);
    };

    process.once("SIGTERM", () => void shutdown("SIGTERM"));
    process.once("SIGINT", () => void shutdown("SIGINT"));
  }

  public async close(): Promise<void> {
    this.isShuttingDown = true;
    return new Promise((resolve, reject) => {
      this.server.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
}
